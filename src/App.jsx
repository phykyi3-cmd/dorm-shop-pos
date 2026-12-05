import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ShoppingBag,
  Package,
  BarChart3,
  Plus,
  Minus,
  Trash2,
  Edit3,
  Check,
  X,
  Download,
  Search,
  Sparkles,
  AlertTriangle,
  Wallet,
  CheckCircle2,
  Lock,
  Unlock,
  Cloud,
  Upload,
} from 'lucide-react'
import {
  DEFAULT_SHOP,
  ITEM_CATEGORIES,
  QUICK_EMOJIS,
  adjustItemStock,
  deleteSaleAndRestoreStock,
  exportFullBackupJSON,
  exportSalesCSV,
  fetchItems,
  fetchSales,
  fetchShop,
  formatMMK,
  formatTime,
  getLocalItemsInstant,
  getLocalSalesInstant,
  getLocalShopInstant,
  markSalePaid,
  normalizeDigits,
  recordSale,
  removeItem,
  restoreFullBackupJSON,
  subscribePosAll,
  toLocalDateKey,
  toLocalMonthKey,
  toSafeInt,
  updateShopName,
  upsertItem,
} from './lib/accountingStore'
import { isSupabaseConfigured } from './lib/supabase'

const PROFIT_PIN = import.meta.env.VITE_POS_PIN || '9856'

export default function App() {
  const [tab, setTab] = useState('sell') // sell | stock | report
  const [items, setItems] = useState(() => getLocalItemsInstant())
  const [sales, setSales] = useState(() => getLocalSalesInstant())
  const [shop, setShop] = useState(() => getLocalShopInstant())
  const [initialLoading, setInitialLoading] = useState(
    () => isSupabaseConfigured && getLocalItemsInstant().length === 0
  )
  const [editingShopName, setEditingShopName] = useState(false)
  const [shopNameInput, setShopNameInput] = useState(() => getLocalShopInstant().name)
  const [saving, setSaving] = useState(false)

  // Profit Vault Passcode State (ALWAYS locked by default; auto-locks when leaving Report tab!)
  const [profitUnlocked, setProfitUnlocked] = useState(false)
  const [pinModalOpen, setPinModalOpen] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState('')
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [lockUntil, setLockUntil] = useState(0)

  // Quick Sell state
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('အားလုံး')
  const [bill, setBill] = useState({})
  const [billModalOpen, setBillModalOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('လက်ငင်း')
  const [saleNote, setSaleNote] = useState('')
  const [toast, setToast] = useState('')

  // Stock modal state
  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [itemFormError, setItemFormError] = useState('')
  const [itemForm, setItemForm] = useState({
    name: '',
    category: 'မုန့်မျိုးစုံ',
    costPrice: '',
    sellPrice: '',
    stock: '',
    emoji: '🍪',
  })

  // Report state
  const todayKey = toLocalDateKey()
  const thisMonthKey = toLocalMonthKey()
  const [reportScope, setReportScope] = useState('daily') // daily | monthly | all
  const [reportDate, setReportDate] = useState(todayKey)
  const [reportMonth, setReportMonth] = useState(thisMonthKey)

  const loadAll = useCallback(async () => {
    try {
      const [s, it, sl] = await Promise.all([
        fetchShop(),
        fetchItems(),
        fetchSales(),
      ])
      setShop(s)
      setItems(it)
      setSales(sl)
    } finally {
      setInitialLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
    const unsub = subscribePosAll(loadAll)
    return () => unsub()
  }, [loadAll])

  // Auto-lock profit vault whenever switching away from Report tab
  const switchTab = (nextTab) => {
    if (nextTab !== 'report' && profitUnlocked) {
      setProfitUnlocked(false)
    }
    setTab(nextTab)
  }

  const showToast = (msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }

  const handleUnlockProfit = (e) => {
    e.preventDefault()
    const now = Date.now()
    if (now < lockUntil) {
      const secs = Math.ceil((lockUntil - now) / 1000)
      setPinError(`အကြိမ်များစွာ မှားနေပါသည်။ ${secs} စက္ကန့် စောင့်ပြီးမှ ပြန်ကြိုးစားပါ။`)
      return
    }
    if (pinInput.trim() === PROFIT_PIN) {
      setProfitUnlocked(true)
      setPinModalOpen(false)
      setPinInput('')
      setPinError('')
      setFailedAttempts(0)
    } else {
      const nextFails = failedAttempts + 1
      setFailedAttempts(nextFails)
      setPinInput('')
      if (nextFails >= 5) {
        setLockUntil(Date.now() + 60000)
        setFailedAttempts(0)
        setPinError('၅ ကြိမ်မှားသွားပါပြီ။ ၆၀ စက္ကန့် ခဏပိတ်ထားပါသည်။')
      } else {
        setPinError(`Passcode မှားနေပါသည် (${5 - nextFails} ကြိမ်ကျန်)။`)
      }
    }
  }

  // Today summary
  const todaySummary = useMemo(() => {
    const todaySales = sales.filter((s) => toLocalDateKey(s.createdAt) === todayKey)
    return {
      count: todaySales.length,
      revenue: todaySales.reduce((a, b) => a + Number(b.totalRevenue || 0), 0),
    }
  }, [sales, todayKey])

  // Filtered items
  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      const matchCat = category === 'အားလုံး' || it.category === category
      const q = search.trim().toLowerCase()
      const matchQ = !q || it.name.toLowerCase().includes(q)
      return matchCat && matchQ
    })
  }, [items, category, search])

  // Bill calculations
  const billEntries = useMemo(() => {
    return Object.entries(bill)
      .map(([id, qty]) => {
        const it = items.find((x) => x.id === id)
        if (!it || qty <= 0) return null
        return { ...it, qty }
      })
      .filter(Boolean)
  }, [bill, items])

  const billQty = billEntries.reduce((s, i) => s + i.qty, 0)
  const billRevenue = billEntries.reduce((s, i) => s + i.sellPrice * i.qty, 0)
  const billCost = billEntries.reduce((s, i) => s + i.costPrice * i.qty, 0)
  const billProfit = billRevenue - billCost

  const addToBill = (item) => {
    const current = bill[item.id] || 0
    if (item.stock > 0 && current >= item.stock) {
      showToast(`"${item.name}" လက်ကျန် ${item.stock} ခုပဲ ရှိပါတော့တယ်`)
      return
    }
    setBill((prev) => ({ ...prev, [item.id]: current + 1 }))
  }

  const removeFromBill = (id) => {
    setBill((prev) => {
      const next = (prev[id] || 0) - 1
      if (next <= 0) {
        const copy = { ...prev }
        delete copy[id]
        return copy
      }
      return { ...prev, [id]: next }
    })
  }

  const handleCompleteSale = async (e) => {
    e.preventDefault()
    if (!billEntries.length || saving) return
    setSaving(true)
    try {
      const newSale = {
        id: `sale_${Date.now()}`,
        createdAt: new Date().toISOString(),
        paymentMethod,
        isPaid: paymentMethod !== 'အကြွေး',
        note: saleNote.trim(),
        items: billEntries.map((i) => ({
          id: i.id,
          name: i.name,
          qty: i.qty,
          costPrice: i.costPrice,
          sellPrice: i.sellPrice,
        })),
        totalRevenue: billRevenue,
        totalCost: billCost,
        totalProfit: billProfit,
      }
      const res = await recordSale(newSale, items)
      await loadAll()
      setBill({})
      setSaleNote('')
      setPaymentMethod('လက်ငင်း')
      setBillModalOpen(false)
      showToast(
        res?.cloudSynced === false
          ? `✓ စက်ထဲသိမ်းပြီး (${formatMMK(billRevenue)})`
          : `✓ အရောင်းမှတ်ပြီး (${formatMMK(billRevenue)})`
      )
    } catch {
      showToast('✗ အရောင်းသိမ်းရာတွင် အမှားဖြစ်သွားပါသည်။ ထပ်စမ်းကြည့်ပါ။')
    } finally {
      setSaving(false)
    }
  }

  const openAddItem = () => {
    setEditingItem(null)
    setItemFormError('')
    setItemForm({
      name: '',
      category: 'မုန့်မျိုးစုံ',
      costPrice: '',
      sellPrice: '',
      stock: '10',
      emoji: '🍪',
    })
    setItemModalOpen(true)
  }

  const openEditItem = (item) => {
    setEditingItem(item)
    setItemFormError('')
    setItemForm({
      name: item.name,
      category: item.category || 'မုန့်မျိုးစုံ',
      costPrice: String(item.costPrice ?? ''),
      sellPrice: String(item.sellPrice ?? ''),
      stock: String(item.stock ?? ''),
      emoji: item.emoji || '🍪',
    })
    setItemModalOpen(true)
  }

  const handleSaveItem = async (e) => {
    e.preventDefault()
    if (saving) return
    setItemFormError('')

    const cleanName = itemForm.name.trim()
    const cleanCost = normalizeDigits(itemForm.costPrice)
    const cleanSell = normalizeDigits(itemForm.sellPrice)
    const cleanStock = normalizeDigits(itemForm.stock)

    if (!cleanName) {
      setItemFormError('ပစ္စည်းအမည် ထည့်ပေးပါ။')
      return
    }
    if (!cleanSell || !/^\d+$/.test(cleanSell)) {
      setItemFormError('ရောင်းဈေးကို ဂဏန်းဖြင့် မှန်ကန်စွာ ထည့်ပေးပါ (ဥပမာ - 900)။')
      return
    }
    if (cleanCost && !/^\d+$/.test(cleanCost)) {
      setItemFormError('အရင်းဈေးကို ဂဏန်းဖြင့် မှန်ကန်စွာ ထည့်ပေးပါ (ဥပမာ - 600)။')
      return
    }
    if (cleanStock && !/^\d+$/.test(cleanStock)) {
      setItemFormError('လက်ကျန်အရေအတွက်ကို ဂဏန်းဖြင့် ထည့်ပေးပါ။')
      return
    }

    setSaving(true)
    try {
      const res = await upsertItem({
        id: editingItem?.id,
        name: cleanName,
        category: itemForm.category || 'မုန့်မျိုးစုံ',
        costPrice: toSafeInt(cleanCost || 0),
        sellPrice: toSafeInt(cleanSell),
        stock: toSafeInt(cleanStock || 0),
        emoji: itemForm.emoji || '🍪',
      })
      await loadAll()
      setItemModalOpen(false)
      if (res?.cloudSynced === false && res?.reason && res.reason !== 'local-only') {
        showToast('✓ စက်ထဲသိမ်းပြီး (အင်တာနက်ရရင် Cloud ပေါ် အလိုအလျောက် တက်ပါမယ်)')
      } else {
        showToast(
          editingItem
            ? '✓ ပစ္စည်းအချက်အလက် ပြင်ဆင်ပြီးပါပြီ'
            : '✓ ပစ္စည်းအသစ် ထည့်ပြီးပါပြီ'
        )
      }
    } catch {
      setItemFormError('သိမ်းဆည်းရာတွင် အမှားဖြစ်သွားပါသည်။ ထပ်စမ်းကြည့်ပါ။')
    } finally {
      setSaving(false)
    }
  }

  const handleQuickRestock = async (item, delta) => {
    await adjustItemStock(item.id, Number(item.stock || 0) + delta)
    await loadAll()
    showToast(`+${delta} ခု လက်ကျန်တိုးပြီး`)
  }

  const handleDeleteItem = async (id) => {
    if (!window.confirm('ဒီပစ္စည်းကို ဖျက်မှာ သေချာပါသလား?')) return
    await removeItem(id)
    await loadAll()
  }

  const handleDeleteSale = async (sale) => {
    if (!window.confirm('ဒီအရောင်းမှတ်တမ်းကို ဖျက်ပြီး လက်ကျန်ပြန်ပေါင်းမလား?'))
      return
    await deleteSaleAndRestoreStock(sale, items)
    await loadAll()
    showToast('✓ မှတ်တမ်းဖျက်ပြီး လက်ကျန်ပြန်ပေါင်းပြီးပါပြီ')
  }

  const handleMarkPaid = async (saleId) => {
    await markSalePaid(saleId)
    await loadAll()
    showToast('✓ အကြွေးရှင်းပြီး မှတ်သားပြီးပါပြီ')
  }

  const reportData = useMemo(() => {
    const scopedSales = sales.filter((s) => {
      if (reportScope === 'daily') return toLocalDateKey(s.createdAt) === reportDate
      if (reportScope === 'monthly') return toLocalMonthKey(s.createdAt) === reportMonth
      return true
    })

    const revenue = scopedSales.reduce((a, b) => a + Number(b.totalRevenue || 0), 0)
    const cost = scopedSales.reduce((a, b) => a + Number(b.totalCost || 0), 0)
    const profit = scopedSales.reduce((a, b) => a + Number(b.totalProfit || 0), 0)
    const unpaidCredit = scopedSales
      .filter((s) => !s.isPaid)
      .reduce((a, b) => a + Number(b.totalRevenue || 0), 0)

    const itemMap = {}
    for (const s of scopedSales) {
      for (const it of s.items || []) {
        if (!itemMap[it.name]) {
          itemMap[it.name] = { name: it.name, qty: 0, revenue: 0, profit: 0 }
        }
        const q = Number(it.qty || 0)
        const rev = Number(it.sellPrice || 0) * q
        const prof = (Number(it.sellPrice || 0) - Number(it.costPrice || 0)) * q
        itemMap[it.name].qty += q
        itemMap[it.name].revenue += rev
        itemMap[it.name].profit += prof
      }
    }
    const itemsBreakdown = Object.values(itemMap).sort(
      (a, b) => b.revenue - a.revenue
    )

    return {
      scopedSales,
      count: scopedSales.length,
      revenue,
      cost,
      profit,
      unpaidCredit,
      itemsBreakdown,
    }
  }, [sales, reportScope, reportDate, reportMonth])

  const totalStockUnits = useMemo(() => {
    return items.reduce((sum, it) => sum + Number(it.stock || 0), 0)
  }, [items])

  const handleSaveShopName = async (e) => {
    e.preventDefault()
    const next = await updateShopName(shopNameInput)
    setShop(next)
    setEditingShopName(false)
  }

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      await restoreFullBackupJSON(parsed)
      await loadAll()
      showToast('✓ Backup Data အားလုံး ပြန်တင်ပြီးပါပြီ!')
    } catch {
      showToast('✗ Backup ဖိုင် မမှန်ကန်ပါ။')
    } finally {
      e.target.value = ''
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0D0B] text-zinc-100 pb-36">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-lime-400 text-black text-xs font-extrabold shadow-[0_8px_30px_rgba(163,230,53,0.4)] whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Header (NO Profit shown here!) */}
      <header className="sticky top-0 z-30 bg-[#0A0D0B]/90 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-lime-300 to-lime-500 text-black flex items-center justify-center text-xl shadow-[0_0_20px_rgba(163,230,53,0.3)] shrink-0">
              🛍️
            </div>
            <div className="min-w-0">
              {editingShopName ? (
                <form onSubmit={handleSaveShopName} className="flex items-center gap-1">
                  <input
                    value={shopNameInput}
                    onChange={(e) => setShopNameInput(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-[#131815] border border-lime-400/60 text-sm font-bold text-white outline-none w-40"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="p-1.5 rounded-lg bg-lime-400 text-black cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  onClick={() => {
                    setShopNameInput(shop.name)
                    setEditingShopName(true)
                  }}
                  className="flex items-center gap-1.5 text-left group cursor-pointer"
                  title="ဆိုင်နာမည်ပြင်ရန် နှိပ်ပါ"
                >
                  <h1 className="font-extrabold text-base text-white truncate">
                    {shop.name}
                  </h1>
                  <Edit3 className="w-3.5 h-3.5 text-zinc-500 group-hover:text-lime-400 shrink-0" />
                </button>
              )}
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Cloud className="w-3 h-3 text-lime-400" />
                <span>
                  {isSupabaseConfigured ? 'Cloud Sync' : 'အရောင်းစာရင်း'}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => switchTab('report')}
            className="px-3 py-1.5 rounded-2xl bg-[#131815] border border-white/15 text-right cursor-pointer hover:border-lime-400/40 transition shrink-0"
          >
            <div className="text-[10px] font-bold text-zinc-400">
              ဒီနေ့ ရောင်းရငွေ
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-lime-400">
              {formatMMK(todaySummary.revenue)}
            </div>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4">
        {/* ================= TAB 1: QUICK SELL (ZERO PROFIT VISIBLE!) ================= */}
        {tab === 'sell' && (
          <div className="space-y-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ရောင်းမယ့် ပစ္စည်းနာမည် ရှာမယ်..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#131815] border border-white/10 focus:border-lime-400/60 focus:ring-2 focus:ring-lime-400/20 outline-none text-sm text-white placeholder:text-zinc-500"
              />
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {ITEM_CATEGORIES.map((cat) => {
                const active = category === cat
                return (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                      active
                        ? 'bg-lime-400 text-black shadow-[0_0_16px_rgba(163,230,53,0.3)]'
                        : 'bg-[#131815] text-zinc-300 border border-white/10 hover:border-lime-400/35'
                    }`}
                  >
                    {active && <span>✓</span>}
                    <span>{cat}</span>
                  </button>
                )
              })}
            </div>

            {initialLoading && items.length === 0 ? (
              <div className="bg-[#131815] rounded-3xl p-10 border border-white/10 text-center space-y-2">
                <div className="text-3xl animate-pulse">☁️</div>
                <p className="text-xs font-bold text-lime-300">
                  စာရင်းများ ဖတ်ယူနေပါသည်...
                </p>
              </div>
            ) : items.length === 0 ? (
              <div className="bg-[#131815] rounded-3xl p-8 border border-lime-400/25 text-center space-y-3">
                <div className="text-5xl">🛍️</div>
                <h2 className="font-extrabold text-base text-white">
                  ဆိုင်အသစ်လေး စတင်ဖို့ အသင့်ဖြစ်ပါပြီ!
                </h2>
                <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                  ကိုယ်ရောင်းမယ့် ပစ္စည်းလေးတွေရဲ့ အရင်းဈေး၊ ရောင်းဈေးနဲ့
                  လက်ကျန်အရေအတွက်ကို အရင်ထည့်လိုက်ပါ။
                </p>
                <button
                  onClick={openAddItem}
                  className="px-5 py-3 rounded-2xl bg-lime-400 hover:bg-lime-300 text-black text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_0_20px_rgba(163,230,53,0.3)] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ပစ္စည်းအသစ် စထည့်မယ်</span>
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="bg-[#131815] rounded-3xl p-10 border border-white/10 text-center text-xs text-zinc-400">
                ရှာဖွေနေသော ပစ္စည်း မတွေ့ပါ။
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredItems.map((item) => {
                  const qty = bill[item.id] || 0
                  const lowStock = item.stock > 0 && item.stock <= 3
                  const outOfStock = item.stock <= 0

                  return (
                    <div
                      key={item.id}
                      onClick={() => !outOfStock && addToBill(item)}
                      className={`bg-[#131815] rounded-3xl p-3.5 border transition select-none flex flex-col justify-between ${
                        outOfStock
                          ? 'opacity-50 border-white/10 cursor-not-allowed'
                          : qty > 0
                            ? 'border-lime-400 shadow-[0_0_20px_rgba(163,230,53,0.16)] cursor-pointer'
                            : 'border-white/10 hover:border-lime-400/40 cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-3xl">{item.emoji || '🍪'}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              outOfStock
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                : lowStock
                                  ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                                  : 'bg-white/5 text-zinc-300 border-white/10'
                            }`}
                          >
                            {outOfStock ? 'ကုန်ပြီ' : `ကျန် ${item.stock}`}
                          </span>
                        </div>
                        <h3 className="font-bold text-sm text-white mt-2.5 leading-snug line-clamp-2">
                          {item.name}
                        </h3>
                      </div>

                      <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between gap-1">
                        <span className="font-extrabold text-sm text-lime-400">
                          {formatMMK(item.sellPrice)}
                        </span>

                        {qty > 0 ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1 bg-[#0A0D0B] border border-lime-400/45 rounded-xl p-0.5"
                          >
                            <button
                              onClick={() => removeFromBill(item.id)}
                              className="w-6 h-6 rounded-lg bg-zinc-800 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-extrabold text-lime-300 w-4 text-center">
                              {qty}
                            </span>
                            <button
                              onClick={() => addToBill(item)}
                              className="w-6 h-6 rounded-lg bg-lime-400 text-black flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="w-7 h-7 rounded-xl bg-lime-400/15 text-lime-300 flex items-center justify-center">
                            <Plus className="w-4 h-4" />
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: INVENTORY / STOCK (NO PROFIT EXPOSED ON LIST) ================= */}
        {tab === 'stock' && (
          <div className="space-y-3.5">
            <div className="bg-[#131815] rounded-2xl p-4 border border-lime-400/25 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-zinc-400 font-semibold">
                  ဆိုင်ရှိ ပစ္စည်းစာရင်း စုစုပေါင်း
                </div>
                <div className="text-lg font-extrabold text-white">
                  {items.length} မျိုး{' '}
                  <span className="text-xs font-semibold text-lime-300">
                    (လက်ကျန် {totalStockUnits} ခု)
                  </span>
                </div>
              </div>
              <button
                onClick={openAddItem}
                className="px-4 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black text-xs font-extrabold flex items-center gap-1.5 shadow-[0_0_16px_rgba(163,230,53,0.25)] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>ပစ္စည်းအသစ်ထည့်မယ်</span>
              </button>
            </div>

            {initialLoading && items.length === 0 ? (
              <div className="bg-[#131815] rounded-3xl p-10 border border-white/10 text-center space-y-2">
                <div className="text-3xl animate-pulse">☁️</div>
                <p className="text-xs font-bold text-lime-300">
                  စာရင်းများ ဖတ်ယူနေပါသည်...
                </p>
              </div>
            ) : items.length === 0 ? (
              <div className="bg-[#131815] rounded-3xl p-10 border border-white/10 text-center text-xs text-zinc-400">
                ပစ္စည်းမထည့်ရသေးပါ။ အပေါ်က &ldquo;ပစ္စည်းအသစ်ထည့်မယ်&rdquo; ကို နှိပ်ပြီး စထည့်နိုင်ပါတယ်။
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((item) => {
                  const low = item.stock <= 3
                  return (
                    <div
                      key={item.id}
                      className="bg-[#131815] rounded-2xl p-3.5 border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-2xl bg-[#1C241E] border border-white/10 flex items-center justify-center text-2xl shrink-0">
                          {item.emoji || '🍪'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="font-bold text-sm text-white truncate">
                              {item.name}
                            </h3>
                            {low && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 flex items-center gap-0.5 shrink-0">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                နည်းနေ
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-lime-400 font-extrabold mt-0.5">
                            ရောင်းဈေး: {formatMMK(item.sellPrice)}
                          </div>
                          <div className="flex items-center gap-1.5 mt-2">
                            <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-zinc-200">
                              လက်ကျန်: {item.stock} ခု
                            </span>
                            <button
                              onClick={() => handleQuickRestock(item, 5)}
                              className="px-2 py-0.5 rounded-lg bg-lime-400/15 hover:bg-lime-400/25 text-lime-300 text-[11px] font-bold cursor-pointer"
                            >
                              +5 ထပ်ဖြည့်
                            </button>
                            <button
                              onClick={() => handleQuickRestock(item, 10)}
                              className="px-2 py-0.5 rounded-lg bg-lime-400/15 hover:bg-lime-400/25 text-lime-300 text-[11px] font-bold cursor-pointer"
                            >
                              +10
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 shrink-0">
                        <button
                          onClick={() => openEditItem(item)}
                          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 cursor-pointer"
                          title="ပြင်မယ်"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 cursor-pointer"
                          title="ဖျက်မယ်"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: ACCOUNTING REPORT + PASSCODE PROFIT VAULT ================= */}
        {tab === 'report' && (
          <div className="space-y-4">
            {/* Scope & Date Filter */}
            <div className="bg-[#131815] rounded-2xl p-3.5 border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {[
                    { id: 'daily', label: 'နေ့အလိုက်' },
                    { id: 'monthly', label: 'လအလိုက်' },
                    { id: 'all', label: 'အားလုံး' },
                  ].map((sc) => (
                    <button
                      key={sc.id}
                      onClick={() => setReportScope(sc.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                        reportScope === sc.id
                          ? 'bg-lime-400 text-black'
                          : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {profitUnlocked && (
                  <button
                    onClick={() =>
                      exportSalesCSV(
                        reportData.scopedSales,
                        `dorm-shop-${reportScope}-${reportDate}.csv`
                      )
                    }
                    disabled={reportData.scopedSales.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-lime-400/15 border border-lime-400/35 hover:bg-lime-400/25 disabled:opacity-35 text-lime-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Excel (CSV) ထုတ်မယ်</span>
                  </button>
                )}
              </div>

              {reportScope === 'daily' && (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-white/15 text-xs font-bold bg-[#0A0D0B] text-white"
                  />
                  {reportDate !== todayKey && (
                    <button
                      onClick={() => setReportDate(todayKey)}
                      className="px-2.5 py-1.5 rounded-xl bg-lime-400/15 text-lime-300 text-xs font-bold cursor-pointer"
                    >
                      ဒီနေ့
                    </button>
                  )}
                </div>
              )}

              {reportScope === 'monthly' && (
                <input
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-white/15 text-xs font-bold bg-[#0A0D0B] text-white"
                />
              )}
            </div>

            {/* Public Sales Cards (Revenue + Unpaid Credit only) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#131815] rounded-2xl p-4 border border-white/10">
                <div className="text-[11px] font-bold text-zinc-400">
                  စုစုပေါင်း ရောင်းရငွေ
                </div>
                <div className="text-xl font-extrabold text-white mt-1">
                  {formatMMK(reportData.revenue)}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {reportData.count} ကြိမ် ရောင်းရ
                </div>
              </div>

              <div className="bg-amber-400/10 rounded-2xl p-4 border border-amber-400/30">
                <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" /> အကြွေးကျန်
                </div>
                <div className="text-xl font-extrabold text-amber-300 mt-1">
                  {formatMMK(reportData.unpaidCredit)}
                </div>
                <div className="text-[11px] text-amber-200/70 mt-0.5">
                  မရှင်းရသေးသော စာရင်း
                </div>
              </div>
            </div>

            {/* PASSCODE-LOCKED PROFIT VAULT */}
            {!profitUnlocked ? (
              <div className="bg-[#131815] rounded-2xl p-4 border border-lime-400/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm text-white">
                      အမြတ်နှင့် အရင်းစာရင်း (လျှို့ဝှက်)
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Passcode ဖြင့် ဖွင့်ကြည့်မှသာ အမြတ်ငွေကို မြင်ရပါမည်
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setPinInput('')
                    setPinError('')
                    setPinModalOpen(true)
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  ဖွင့်ကြည့်မယ်
                </button>
              </div>
            ) : (
              <div className="bg-[#131D15] rounded-2xl p-4 border border-lime-400/50 space-y-3 shadow-[0_0_24px_rgba(163,230,53,0.1)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-lime-300 flex items-center gap-1.5">
                    <Unlock className="w-4 h-4" /> အမြတ်စာရင်း ဖွင့်ထားသည်
                  </div>
                  <button
                    onClick={() => setProfitUnlocked(false)}
                    className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Lock className="w-3 h-3" /> ပြန်ဖုံးမယ်
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-[#0A0D0B] rounded-xl p-3.5 border border-lime-400/30">
                    <div className="text-[11px] font-bold text-lime-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> အသားတင် အမြတ်ငွေ
                    </div>
                    <div className="text-xl font-extrabold text-lime-400 mt-1">
                      +{formatMMK(reportData.profit)}
                    </div>
                  </div>
                  <div className="bg-[#0A0D0B] rounded-xl p-3.5 border border-white/10">
                    <div className="text-[11px] font-bold text-zinc-400">
                      စုစုပေါင်း အရင်းငွေ
                    </div>
                    <div className="text-xl font-extrabold text-zinc-200 mt-1">
                      {formatMMK(reportData.cost)}
                    </div>
                  </div>
                </div>

                {/* Permanent JSON Backup / Restore buttons */}
                <div className="flex flex-wrap gap-2 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => exportFullBackupJSON(shop, items, sales)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Backup သိမ်းမယ် (.json)
                  </button>
                  <label className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Backup ပြန်တင်မယ်
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleRestoreFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Item-by-Item Breakdown */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-2.5">
              <h3 className="font-extrabold text-sm text-white">
                ပစ္စည်းတစ်မျိုးချင်းစီ ရောင်းရမှု
              </h3>
              {reportData.itemsBreakdown.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">
                  အရောင်းမှတ်တမ်း မရှိသေးပါ။
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {reportData.itemsBreakdown.map((it) => (
                    <div
                      key={it.name}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {it.name}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          ရောင်းရ: {it.qty} ခု
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-white">
                          {formatMMK(it.revenue)}
                        </div>
                        {profitUnlocked && (
                          <div className="text-[11px] font-bold text-lime-400">
                            မြတ် +{formatMMK(it.profit)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Detailed Sales History Log */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-3">
              <h3 className="font-extrabold text-sm text-white">
                အရောင်းမှတ်တမ်း အသေးစိတ် ({reportData.scopedSales.length})
              </h3>
              {reportData.scopedSales.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">
                  ရောင်းထားသော မှတ်တမ်း မရှိသေးပါ။
                </p>
              ) : (
                <div className="space-y-2.5">
                  {reportData.scopedSales.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-2xl bg-[#0A0D0B] border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-zinc-400">
                            {toLocalDateKey(s.createdAt)} · {formatTime(s.createdAt)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              !s.isPaid
                                ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                                : 'bg-lime-400/15 text-lime-300 border-lime-400/30'
                            }`}
                          >
                            {s.paymentMethod}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteSale(s)}
                          className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          title="ဖျက်ပြီး လက်ကျန်ပြန်ပေါင်းမယ်"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-xs text-zinc-200">
                        {(s.items || [])
                          .map((i) => `${i.name} × ${i.qty}`)
                          .join('၊ ')}
                      </div>

                      {s.note && (
                        <div className="text-[11px] text-zinc-400">
                          📝 {s.note}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <div className="text-xs font-extrabold text-white">
                          ရောင်း: {formatMMK(s.totalRevenue)}
                          {profitUnlocked && (
                            <span className="text-lime-400 ml-2">
                              (မြတ် +{formatMMK(s.totalProfit)})
                            </span>
                          )}
                        </div>
                        {!s.isPaid && (
                          <button
                            onClick={() => handleMarkPaid(s.id)}
                            className="px-2.5 py-1 rounded-lg bg-lime-400 text-black text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> ရှင်းပြီးပြီ
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Floating Bill Bar (NO Profit shown here!) */}
      {tab === 'sell' && billQty > 0 && (
        <div className="fixed bottom-20 left-0 right-0 z-30 px-4">
          <div className="max-w-3xl mx-auto">
            <button
              onClick={() => setBillModalOpen(true)}
              className="w-full py-3.5 px-5 rounded-2xl bg-lime-400 hover:bg-lime-300 text-black shadow-[0_8px_30px_rgba(163,230,53,0.35)] flex items-center justify-between transition cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-xl bg-black text-lime-400 font-extrabold text-sm flex items-center justify-center">
                  {billQty}
                </span>
                <div className="text-left">
                  <div className="text-[11px] text-black/75 font-bold">
                    စုစုပေါင်း ကျသင့်ငွေ
                  </div>
                  <div className="font-extrabold text-sm">
                    {formatMMK(billRevenue)}
                  </div>
                </div>
              </div>
              <span className="font-extrabold text-sm">
                အရောင်းမှတ်မယ် →
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#0D110E]/95 backdrop-blur-xl border-t border-white/10">
        <div className="max-w-3xl mx-auto px-4 py-2 grid grid-cols-3 gap-2">
          {[
            { id: 'sell', label: 'အရောင်းမှတ်', icon: ShoppingBag },
            { id: 'stock', label: 'ပစ္စည်းစာရင်း', icon: Package },
            { id: 'report', label: 'စာရင်းချုပ်', icon: BarChart3 },
          ].map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                onClick={() => switchTab(t.id)}
                className={`py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-lime-400 text-black shadow-[0_0_16px_rgba(163,230,53,0.3)]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* Passcode Modal for Unlocking Profit Vault */}
      {pinModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUnlockProfit}
            className="bg-[#131815] border border-lime-400/35 w-full max-w-xs rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <div className="w-12 h-12 rounded-2xl bg-lime-400/15 border border-lime-400/30 text-lime-400 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="text-center">
              <h3 className="font-extrabold text-base text-white">
                အမြတ်စာရင်း ဖွင့်ရန်
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                လျှို့ဝှက် Passcode ရိုက်ထည့်ပါ
              </p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value)
                setPinError('')
              }}
              placeholder="••••"
              className="w-full text-center tracking-widest text-xl font-extrabold px-4 py-3 rounded-2xl bg-[#0A0D0B] border border-white/15 focus:border-lime-400 text-white outline-none"
              autoFocus
            />
            {pinError && (
              <p className="text-xs text-rose-400 text-center font-semibold">
                {pinError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-zinc-300 font-bold text-sm cursor-pointer"
              >
                ပိတ်မယ်
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-extrabold text-sm cursor-pointer"
              >
                ဖွင့်မယ်
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Sale Modal (NO Profit shown!) */}
      {billModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCompleteSale}
            className="bg-[#121714] border border-white/15 w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-base text-white">
                အရောင်းစာရင်း သိမ်းရန်
              </h2>
              <button
                type="button"
                onClick={() => setBillModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#0A0D0B] border border-white/10 rounded-2xl p-3.5 space-y-2">
              {billEntries.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-xs sm:text-sm"
                >
                  <span className="font-semibold text-zinc-200">
                    {item.qty}× {item.name}
                  </span>
                  <span className="font-bold text-white">
                    {formatMMK(item.sellPrice * item.qty)}
                  </span>
                </div>
              ))}
              <div className="border-t border-white/10 pt-2 mt-2 flex justify-between font-extrabold text-sm">
                <span>စုစုပေါင်း ကျသင့်ငွေ</span>
                <span className="text-lime-400">{formatMMK(billRevenue)}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1.5">
                ငွေချေပုံစံ
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['လက်ငင်း', 'KPay/Wave', 'အကြွေး'].map((pm) => (
                  <button
                    type="button"
                    key={pm}
                    onClick={() => setPaymentMethod(pm)}
                    className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      paymentMethod === pm
                        ? 'bg-lime-400/15 border-lime-400 text-lime-300'
                        : 'bg-[#0A0D0B] border-white/15 text-zinc-400'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                မှတ်ချက် {paymentMethod === 'အကြွေး' ? '(ဝယ်သူနာမည် ထည့်ပါ)' : '(မထည့်လည်းရ)'}
              </label>
              <input
                type="text"
                required={paymentMethod === 'အကြွေး'}
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                placeholder="ဥပမာ - အခန်း ၃၀၂ မစု"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 disabled:opacity-50 text-black font-extrabold text-sm shadow-[0_6px_20px_rgba(163,230,53,0.3)] cursor-pointer"
            >
              {saving ? 'သိမ်းနေပါသည်...' : `✓ အရောင်းသိမ်းမယ် (${formatMMK(billRevenue)})`}
            </button>
          </form>
        </div>
      )}

      {/* Add / Edit Stock Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveItem}
            className="bg-[#121714] border border-white/15 w-full max-w-md rounded-3xl p-5 space-y-3.5 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-extrabold text-base text-white">
              {editingItem ? 'ပစ္စည်းအချက်အလက် ပြင်ရန်' : 'ပစ္စည်းအသစ် ထည့်ရန်'}
            </h3>

            {itemFormError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-semibold">
                ⚠️ {itemFormError}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                ပစ္စည်းအမည် *
              </label>
              <input
                type="text"
                value={itemForm.name}
                onChange={(e) => {
                  setItemFormError('')
                  setItemForm({ ...itemForm, name: e.target.value })
                }}
                placeholder="ဥပမာ - မားမားခေါက်ဆွဲ / ကော်ဖီမစ်"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1">
                  အရင်းဈေး (Ks)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={itemForm.costPrice}
                  onChange={(e) => {
                    setItemFormError('')
                    setItemForm({ ...itemForm, costPrice: e.target.value })
                  }}
                  placeholder="600"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1">
                  ရောင်းဈေး (Ks) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={itemForm.sellPrice}
                  onChange={(e) => {
                    setItemFormError('')
                    setItemForm({ ...itemForm, sellPrice: e.target.value })
                  }}
                  placeholder="900"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1">
                  လက်ကျန်အရေအတွက်
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={itemForm.stock}
                  onChange={(e) => {
                    setItemFormError('')
                    setItemForm({ ...itemForm, stock: e.target.value })
                  }}
                  placeholder="10"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-400 block mb-1">
                  အမျိုးအစား
                </label>
                <select
                  value={itemForm.category}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, category: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-lime-400"
                >
                  {ITEM_CATEGORIES.filter((c) => c !== 'အားလုံး').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1.5">
                ပုံသင်္ကေတ (Emoji)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    type="button"
                    key={em}
                    onClick={() => setItemForm({ ...itemForm, emoji: em })}
                    className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center border cursor-pointer ${
                      itemForm.emoji === em
                        ? 'bg-lime-400/20 border-lime-400'
                        : 'bg-[#0A0D0B] border-white/10'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-zinc-300 font-bold text-sm cursor-pointer"
              >
                မလုပ်တော့ပါ
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-50 text-black font-extrabold text-sm cursor-pointer"
              >
                {saving ? 'သိမ်းနေ...' : 'သိမ်းမယ်'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
