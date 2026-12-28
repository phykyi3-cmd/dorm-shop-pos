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
  ArrowLeftRight,
  Star,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
} from 'lucide-react'
import {
  DEFAULT_SHOP,
  ITEM_CATEGORIES,
  QUICK_EMOJIS,
  addExpenseInstant,
  adjustItemStockInstant,
  deleteSaleAndRestoreStockInstant,
  exportFullBackupJSON,
  exportSalesCSV,
  fetchExpenses,
  fetchItems,
  fetchSales,
  fetchShop,
  fetchStockLogs,
  formatMMK,
  formatTime,
  getLocalExpensesInstant,
  getLocalItemsInstant,
  getLocalSalesInstant,
  getLocalShopInstant,
  getLocalStockLogsInstant,
  markSalePaidInstant,
  normalizeDigits,
  recordSaleInstant,
  removeExpenseInstant,
  removeItemInstant,
  restoreFullBackupJSON,
  subscribePosAll,
  toLocalDateKey,
  toLocalMonthKey,
  toSafeInt,
  updateShopNameInstant,
  upsertItemInstant,
} from './lib/accountingStore'
import { isSupabaseConfigured } from './lib/supabase'

const PROFIT_PIN = import.meta.env.VITE_POS_PIN || '9856'

export default function App() {
  const [tab, setTab] = useState('sell') // sell | stock | ledger | report
  const [items, setItems] = useState(() => getLocalItemsInstant())
  const [sales, setSales] = useState(() => getLocalSalesInstant())
  const [stockLogs, setStockLogs] = useState(() => getLocalStockLogsInstant())
  const [expenses, setExpenses] = useState(() => getLocalExpensesInstant())
  const [shop, setShop] = useState(() => getLocalShopInstant())
  const [initialLoading, setInitialLoading] = useState(
    () => isSupabaseConfigured && getLocalItemsInstant().length === 0
  )
  const [editingShopName, setEditingShopName] = useState(false)
  const [shopNameInput, setShopNameInput] = useState(() => getLocalShopInstant().name)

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

  // Custom Restock Modal state
  const [restockTarget, setRestockTarget] = useState(null)
  const [restockQty, setRestockQty] = useState('4')
  const [restockNote, setRestockNote] = useState('')

  // Ledger (Stock In/Out & Top Sellers) state
  const [topPeriod, setTopPeriod] = useState('week') // week | month | all
  const [logFilter, setLogFilter] = useState('all') // all | in | out
  const [logDateFilter, setLogDateFilter] = useState('all') // all | today | custom
  const [logCustomDate, setLogCustomDate] = useState(() => toLocalDateKey())
  const [logSearch, setLogSearch] = useState('')
  const [restockDate, setRestockDate] = useState(() => toLocalDateKey())

  // Expenses Modal state (ပစ္စည်းသွားဝယ်တဲ့နေ့ ထွေထွေသုံးစရိတ်)
  const [expenseModalOpen, setExpenseModalOpen] = useState(false)
  const [expenseForm, setExpenseForm] = useState({
    expenseDate: toLocalDateKey(),
    title: '',
    amount: '',
    note: '',
  })

  // Report state
  const todayKey = toLocalDateKey()
  const yesterdayKey = toLocalDateKey(new Date(Date.now() - 86400000).toISOString())
  const thisMonthKey = toLocalMonthKey()
  const [reportScope, setReportScope] = useState('daily') // daily | monthly | all
  const [reportDate, setReportDate] = useState(todayKey)
  const [reportMonth, setReportMonth] = useState(thisMonthKey)
  const [creditTab, setCreditTab] = useState('unpaid') // unpaid | paid
  const [creditSearch, setCreditSearch] = useState('')

  const loadAll = useCallback(async () => {
    try {
      const [s, it, sl, lg, ex] = await Promise.all([
        fetchShop(),
        fetchItems(),
        fetchSales(),
        fetchStockLogs(),
        fetchExpenses(),
      ])
      setShop(s)
      setItems(it)
      setSales(sl)
      setStockLogs(lg)
      setExpenses(ex)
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

  const handleCompleteSale = (e) => {
    e.preventDefault()
    if (!billEntries.length) return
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
    const { nextSales, nextItems, nextLogs } = recordSaleInstant(newSale, items)
    setSales(nextSales)
    setItems(nextItems)
    setStockLogs(nextLogs)
    setBill({})
    setSaleNote('')
    setPaymentMethod('လက်ငင်း')
    setBillModalOpen(false)
    showToast(`✓ အရောင်းမှတ်ပြီး (${formatMMK(billRevenue)})`)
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

  const handleSaveItem = (e) => {
    e.preventDefault()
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

    const { nextList, nextLogs } = upsertItemInstant({
      id: editingItem?.id,
      name: cleanName,
      category: itemForm.category || 'မုန့်မျိုးစုံ',
      costPrice: toSafeInt(cleanCost || 0),
      sellPrice: toSafeInt(cleanSell),
      stock: toSafeInt(cleanStock || 0),
      emoji: itemForm.emoji || '🍪',
    })
    setItems(nextList)
    setStockLogs(nextLogs)
    setItemModalOpen(false)
    showToast(
      editingItem
        ? '✓ ပစ္စည်းအချက်အလက် ပြင်ဆင်ပြီးပါပြီ'
        : '✓ ပစ္စည်းအသစ် ထည့်ပြီးပါပြီ'
    )
  }

  const handleQuickRestock = (item, delta, note = 'Stock ထပ်ဖြည့်') => {
    const { nextList, nextLogs } = adjustItemStockInstant(
      item.id,
      Number(item.stock || 0) + delta,
      note
    )
    setItems(nextList)
    setStockLogs(nextLogs)
    showToast(`+${delta} ခု လက်ကျန်တိုးပြီး`)
  }

  const handleCustomRestockSubmit = (e) => {
    e.preventDefault()
    if (!restockTarget) return
    const qty = toSafeInt(restockQty)
    if (qty <= 0) {
      showToast('အရေအတွက် ၁ ခုနှင့်အထက် ထည့်ပေးပါ')
      return
    }
    handleQuickRestock(
      restockTarget,
      qty,
      restockNote.trim() || 'Stock ထပ်ဖြည့်'
    )
    setRestockTarget(null)
    setRestockNote('')
  }

  const handleDeleteItem = (id) => {
    if (!window.confirm('ဒီပစ္စည်းကို ဖျက်မှာ သေချာပါသလား?')) return
    const nextItems = removeItemInstant(id)
    setItems(nextItems)
  }

  const handleDeleteSale = (sale) => {
    if (!window.confirm('ဒီအရောင်းမှတ်တမ်းကို ဖျက်ပြီး လက်ကျန်ပြန်ပေါင်းမလား?'))
      return
    const { nextSales, nextItems, nextLogs } = deleteSaleAndRestoreStockInstant(
      sale,
      items
    )
    setSales(nextSales)
    setItems(nextItems)
    setStockLogs(nextLogs)
    showToast('✓ မှတ်တမ်းဖျက်ပြီး လက်ကျန်ပြန်ပေါင်းပြီးပါပြီ')
  }

  const handleMarkPaid = (saleId) => {
    const nextSales = markSalePaidInstant(saleId)
    setSales(nextSales)
    showToast('✓ အကြွေးရှင်းပြီး မှတ်သားပြီးပါပြီ')
  }

  const handleMarkBuyerAllPaid = (saleIds, buyerName) => {
    if (
      !window.confirm(
        `${buyerName} ၏ အကြွေးအားလုံး (${saleIds.length} ကြိမ်) ကို ရှင်းပြီးအဖြစ် မှတ်သားမလား?`
      )
    )
      return
    let latest = sales
    for (const sid of saleIds) {
      latest = markSalePaidInstant(sid)
    }
    setSales(latest)
    showToast(`✓ ${buyerName} ၏ အကြွေးအားလုံး ရှင်းပြီးပါပြီ`)
  }

  const handleAddExpense = (e) => {
    e.preventDefault()
    const cleanTitle = expenseForm.title.trim()
    const amt = toSafeInt(expenseForm.amount)
    if (!cleanTitle || amt <= 0) {
      showToast('အကြောင်းအရာနှင့် ပမာဏ မှန်ကန်စွာ ထည့်ပေးပါ')
      return
    }
    const nextExpenses = addExpenseInstant({
      expenseDate: expenseForm.expenseDate || todayKey,
      title: cleanTitle,
      amount: amt,
      note: expenseForm.note.trim(),
    })
    setExpenses(nextExpenses)
    setExpenseModalOpen(false)
    setExpenseForm({ expenseDate: todayKey, title: '', amount: '', note: '' })
    showToast(`✓ စရိတ်မှတ်ပြီး (${formatMMK(amt)})`)
  }

  const handleDeleteExpense = (id) => {
    if (!window.confirm('ဒီစရိတ်မှတ်တမ်းကို ဖျက်မှာ သေချာပါသလား?')) return
    setExpenses(removeExpenseInstant(id))
    showToast('✓ စရိတ်မှတ်တမ်း ဖျက်ပြီးပါပြီ')
  }

  const reportData = useMemo(() => {
    const scopedSales = sales.filter((s) => {
      if (reportScope === 'daily') return toLocalDateKey(s.createdAt) === reportDate
      if (reportScope === 'monthly') return toLocalMonthKey(s.createdAt) === reportMonth
      return true
    })

    const scopedExpenses = expenses.filter((ex) => {
      const dKey = ex.expenseDate || toLocalDateKey(ex.createdAt)
      if (reportScope === 'daily') return dKey === reportDate
      if (reportScope === 'monthly') return dKey.slice(0, 7) === reportMonth
      return true
    })

    const revenue = scopedSales.reduce((a, b) => a + Number(b.totalRevenue || 0), 0)
    const cost = scopedSales.reduce((a, b) => a + Number(b.totalCost || 0), 0)
    const profit = scopedSales.reduce((a, b) => a + Number(b.totalProfit || 0), 0)
    const totalExpenses = scopedExpenses.reduce((a, b) => a + Number(b.amount || 0), 0)

    let cashTotal = 0
    let kpayTotal = 0
    let creditTotal = 0
    for (const s of scopedSales) {
      const amt = Number(s.totalRevenue || 0)
      if (!s.isPaid || s.paymentMethod === 'အကြွေး') {
        creditTotal += amt
      } else if (String(s.paymentMethod || '').includes('KPay')) {
        kpayTotal += amt
      } else {
        cashTotal += amt
      }
    }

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

    // Daily Payment Summary History (separate per-day record for KPay / အကြွေး / လက်ငင်း)
    const dailyMap = {}
    for (const s of sales) {
      const dKey = toLocalDateKey(s.createdAt) || 'Unknown'
      if (!dailyMap[dKey]) {
        dailyMap[dKey] = { date: dKey, cash: 0, kpay: 0, credit: 0, total: 0, count: 0 }
      }
      const amt = Number(s.totalRevenue || 0)
      dailyMap[dKey].total += amt
      dailyMap[dKey].count += 1
      if (!s.isPaid || s.paymentMethod === 'အကြွေး') {
        dailyMap[dKey].credit += amt
      } else if (String(s.paymentMethod || '').includes('KPay')) {
        dailyMap[dKey].kpay += amt
      } else {
        dailyMap[dKey].cash += amt
      }
    }
    const dailyPaymentHistory = Object.values(dailyMap).sort((a, b) =>
      b.date.localeCompare(a.date)
    )

    return {
      scopedSales,
      scopedExpenses,
      count: scopedSales.length,
      revenue,
      cost,
      profit,
      totalExpenses,
      netProfitAfterExpenses: profit - totalExpenses,
      cashTotal,
      kpayTotal,
      creditTotal,
      unpaidCredit,
      itemsBreakdown,
      dailyPaymentHistory,
    }
  }, [sales, expenses, reportScope, reportDate, reportMonth])

  // Dedicated Credit Buyers Ledger (အကြွေးဝယ်ထားသူများ သီးသန့်စာရင်း)
  const creditLedger = useMemo(() => {
    const unpaidSales = sales.filter(
      (s) => !s.isPaid || s.paymentMethod === 'အကြွေး'
    )
    const paidCreditSales = sales.filter(
      (s) => s.isPaid && String(s.paymentMethod || '').includes('ရှင်းပြီး')
    )
    const totalAllUnpaid = unpaidSales.reduce(
      (sum, s) => sum + Number(s.totalRevenue || 0),
      0
    )

    const activeSales = creditTab === 'unpaid' ? unpaidSales : paidCreditSales
    const groupMap = {}
    for (const s of activeSales) {
      const buyerName = (s.note || '').trim() || 'အမည်မထည့်ထားသူ'
      if (!groupMap[buyerName]) {
        groupMap[buyerName] = {
          buyerName,
          totalAmount: 0,
          count: 0,
          sales: [],
          latestAt: s.createdAt,
        }
      }
      groupMap[buyerName].totalAmount += Number(s.totalRevenue || 0)
      groupMap[buyerName].count += 1
      groupMap[buyerName].sales.push(s)
      if ((s.createdAt || '') > (groupMap[buyerName].latestAt || '')) {
        groupMap[buyerName].latestAt = s.createdAt
      }
    }

    const q = creditSearch.trim().toLowerCase()
    const groups = Object.values(groupMap)
      .filter((g) => {
        if (!q) return true
        if (g.buyerName.toLowerCase().includes(q)) return true
        return g.sales.some((s) =>
          (s.items || []).some((it) =>
            String(it.name || '').toLowerCase().includes(q)
          )
        )
      })
      .sort((a, b) => b.totalAmount - a.totalAmount)

    const unpaidBuyerSet = new Set(
      unpaidSales.map((s) => (s.note || '').trim() || 'အမည်မထည့်ထားသူ')
    )

    return {
      totalAllUnpaid,
      unpaidCount: unpaidSales.length,
      unpaidBuyersCount: unpaidBuyerSet.size,
      paidCount: paidCreditSales.length,
      activeCount: activeSales.length,
      groups,
    }
  }, [sales, creditTab, creditSearch])

  // Daily Restock Summary (ဒီနေ့ / မနေ့က / နေ့ရက်အလိုက် ပစ္စည်းဖြည့်မှတ်တမ်း သီးသန့်)
  const dailyRestockSummary = useMemo(() => {
    const allRestockLogs = stockLogs.filter(
      (l) => l.changeQty > 0 && ['add', 'restock'].includes(l.actionType)
    )

    // Group by date for Daily Restock History
    const byDateMap = {}
    for (const l of allRestockLogs) {
      const dKey = toLocalDateKey(l.createdAt) || 'Unknown'
      const matched = items.find((x) => x.id === l.itemId || x.name === l.itemName)
      const qty = Number(l.changeQty || 0)
      const retail = qty * Number(matched?.sellPrice || 0)
      const cost = qty * Number(matched?.costPrice || 0)
      if (!byDateMap[dKey]) {
        byDateMap[dKey] = { date: dKey, totalQty: 0, retailValue: 0, costValue: 0, count: 0 }
      }
      byDateMap[dKey].totalQty += qty
      byDateMap[dKey].retailValue += retail
      byDateMap[dKey].costValue += cost
      byDateMap[dKey].count += 1
    }
    const history = Object.values(byDateMap).sort((a, b) =>
      b.date.localeCompare(a.date)
    )

    const dayLogs = allRestockLogs.filter(
      (l) => toLocalDateKey(l.createdAt) === restockDate
    )

    const itemMap = {}
    let totalQty = 0
    let totalRetailValue = 0
    let totalCostValue = 0

    for (const l of dayLogs) {
      const matched = items.find((x) => x.id === l.itemId || x.name === l.itemName)
      const unitSell = Number(matched?.sellPrice || 0)
      const unitCost = Number(matched?.costPrice || 0)
      const qty = Number(l.changeQty || 0)
      totalQty += qty
      totalRetailValue += qty * unitSell
      totalCostValue += qty * unitCost

      const key = l.itemId || l.itemName
      if (!itemMap[key]) {
        itemMap[key] = {
          id: key,
          name: matched?.name || l.itemName,
          emoji: matched?.emoji || l.emoji || '🍪',
          qty: 0,
          retailValue: 0,
          costValue: 0,
        }
      }
      itemMap[key].qty += qty
      itemMap[key].retailValue += qty * unitSell
      itemMap[key].costValue += qty * unitCost
    }

    return {
      entriesCount: dayLogs.length,
      totalQty,
      totalRetailValue,
      totalCostValue,
      itemsList: Object.values(itemMap).sort((a, b) => b.qty - a.qty),
      history,
    }
  }, [stockLogs, items, restockDate])

  const inventoryStats = useMemo(() => {
    let totalUnits = 0
    let retailValue = 0
    let costValue = 0
    let outOfStock = 0
    for (const it of items) {
      const st = Number(it.stock || 0)
      totalUnits += st
      retailValue += st * Number(it.sellPrice || 0)
      costValue += st * Number(it.costPrice || 0)
      if (st <= 0) outOfStock += 1
    }
    return {
      totalUnits,
      retailValue,
      costValue,
      expectedProfit: retailValue - costValue,
      outOfStock,
    }
  }, [items])

  const totalStockUnits = inventoryStats.totalUnits

  // 3-Level Colored Star Ranking (this week / this month / all time)
  const topSellers = useMemo(() => {
    const nowMs = Date.now()
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
    const scopedSales = sales.filter((s) => {
      if (topPeriod === 'week') {
        const t = new Date(s.createdAt).getTime()
        return !Number.isNaN(t) && nowMs - t <= sevenDaysMs
      }
      if (topPeriod === 'month') {
        return toLocalMonthKey(s.createdAt) === thisMonthKey
      }
      return true
    })

    const map = {}
    for (const s of scopedSales) {
      for (const it of s.items || []) {
        const key = it.id || it.name
        const currentItem = items.find((x) => x.id === it.id || x.name === it.name)
        if (!map[key]) {
          map[key] = {
            id: key,
            name: currentItem?.name || it.name,
            emoji: currentItem?.emoji || '🍪',
            soldQty: 0,
            revenue: 0,
            stock: currentItem ? Number(currentItem.stock || 0) : null,
          }
        }
        const q = Number(it.qty || 0)
        map[key].soldQty += q
        map[key].revenue += Number(it.sellPrice || 0) * q
      }
    }

    const sorted = Object.values(map)
      .filter((x) => x.soldQty > 0)
      .sort((a, b) => b.soldQty - a.soldQty || b.revenue - a.revenue)

    const n = sorted.length
    const level3Cutoff = Math.max(1, Math.min(3, Math.ceil(n * 0.2)))
    const level2Cutoff = Math.max(level3Cutoff, Math.ceil(n * 0.55))

    return sorted.map((row, idx) => {
      const level = idx < level3Cutoff ? 3 : idx < level2Cutoff ? 2 : 1
      return { ...row, rank: idx + 1, level }
    })
  }, [sales, items, topPeriod, thisMonthKey])

  // Combined Stock In/Out History (real pos_stock_logs + deduped historical sales outflows)
  const ledgerData = useMemo(() => {
    const existingIds = new Set(stockLogs.map((l) => l.id))
    const historicalOutflows = []
    for (const s of sales) {
      for (const it of s.items || []) {
        const detId = `log_sale_${s.id}_${it.id}`
        if (!existingIds.has(detId)) {
          const currentItem = items.find((x) => x.id === it.id || x.name === it.name)
          historicalOutflows.push({
            id: detId,
            createdAt: s.createdAt,
            itemId: it.id,
            itemName: it.name,
            emoji: currentItem?.emoji || '🍪',
            changeQty: -Number(it.qty || 0),
            prevStock: null,
            newStock: null,
            actionType: 'sale',
            note: `အရောင်း (${s.paymentMethod || 'လက်ငင်း'})${s.note ? ` · ${s.note}` : ''}`,
          })
        }
      }
    }

    const allLogs = [...stockLogs, ...historicalOutflows].sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    )

    const q = logSearch.trim().toLowerCase()
    const filtered = allLogs.filter((l) => {
      if (logFilter === 'in' && l.changeQty <= 0) return false
      if (logFilter === 'out' && l.changeQty >= 0) return false
      if (logDateFilter === 'today' && toLocalDateKey(l.createdAt) !== todayKey) {
        return false
      }
      if (
        logDateFilter === 'custom' &&
        toLocalDateKey(l.createdAt) !== logCustomDate
      ) {
        return false
      }
      if (
        q &&
        !String(l.itemName || '').toLowerCase().includes(q) &&
        !String(l.note || '').toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })

    let totalIn = 0
    let totalOut = 0
    for (const l of filtered) {
      if (l.changeQty > 0) totalIn += l.changeQty
      else totalOut += Math.abs(l.changeQty)
    }

    return { filtered, totalIn, totalOut }
  }, [stockLogs, sales, items, logFilter, logDateFilter, logCustomDate, logSearch, todayKey])

  const handleSaveShopName = (e) => {
    e.preventDefault()
    const next = updateShopNameInstant(shopNameInput)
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
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-zinc-200">
                              လက်ကျန်: {item.stock} ခု
                            </span>
                            <button
                              onClick={() => {
                                setRestockTarget(item)
                                setRestockQty('4')
                                setRestockNote('')
                              }}
                              className="px-2 py-0.5 rounded-lg bg-lime-400 text-black text-[11px] font-extrabold cursor-pointer"
                            >
                              + ထည့်
                            </button>
                            <button
                              onClick={() => handleQuickRestock(item, 5)}
                              className="px-2 py-0.5 rounded-lg bg-lime-400/15 hover:bg-lime-400/25 text-lime-300 text-[11px] font-bold cursor-pointer"
                            >
                              +5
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

        {/* ================= TAB 3: STOCK LEDGER, VALUATION & 3-LEVEL STAR RANKING ================= */}
        {tab === 'ledger' && (
          <div className="space-y-4">
            {/* 1. Live Remaining Inventory Valuation */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#131815] rounded-2xl p-4 border border-white/10">
                <div className="text-[11px] font-bold text-zinc-400">
                  လက်ကျန်မုန့် စုစုပေါင်း
                </div>
                <div className="text-xl font-extrabold text-white mt-1">
                  {inventoryStats.totalUnits.toLocaleString('en-US')} ခု
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {items.length} မျိုး{' '}
                  {inventoryStats.outOfStock > 0 && (
                    <span className="text-rose-400 font-bold">
                      · ကုန်နေ {inventoryStats.outOfStock} မျိုး
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-[#131D15] rounded-2xl p-4 border border-lime-400/35">
                <div className="text-[11px] font-bold text-lime-300">
                  လက်ကျန်တန်ဖိုး (ရောင်းဈေး)
                </div>
                <div className="text-xl font-extrabold text-lime-400 mt-1">
                  {formatMMK(inventoryStats.retailValue)}
                </div>
                <div className="text-[11px] text-lime-200/70 mt-0.5">
                  လက်ကျန်ပစ္စည်း အားလုံးတန်ဖိုး
                </div>
              </div>
            </div>

            {profitUnlocked && (
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#131815] rounded-2xl p-3.5 border border-white/10">
                  <div className="text-[10px] font-bold text-zinc-400">
                    လက်ကျန် အရင်းတန်ဖိုး (Unlocked)
                  </div>
                  <div className="text-base font-extrabold text-zinc-200 mt-0.5">
                    {formatMMK(inventoryStats.costValue)}
                  </div>
                </div>
                <div className="bg-[#131815] rounded-2xl p-3.5 border border-lime-400/25">
                  <div className="text-[10px] font-bold text-lime-300">
                    ရောင်းကုန်ရင် ရမယ့်အမြတ်
                  </div>
                  <div className="text-base font-extrabold text-lime-400 mt-0.5">
                    +{formatMMK(inventoryStats.expectedProfit)}
                  </div>
                </div>
              </div>
            )}

            {/* 1.5 Dedicated Daily Restock Record (နေ့စဉ် ပစ္စည်းဖြည့်မှတ်တမ်း သီးသန့်) */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-lime-400/35 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-sm text-white">
                    📦 နေ့စဉ် ပစ္စည်းဖြည့်မှတ်တမ်း (သီးသန့်)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    ရက်စွဲအလိုက် (ဒီနေ့ / မနေ့က) ဖြည့်ထားသော ပစ္စည်းနှင့် တန်ဖိုး
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRestockDate(todayKey)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      restockDate === todayKey
                        ? 'bg-lime-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    ဒီနေ့
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestockDate(yesterdayKey)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      restockDate === yesterdayKey
                        ? 'bg-lime-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    မနေ့က
                  </button>
                  <input
                    type="date"
                    value={restockDate}
                    onChange={(e) => setRestockDate(e.target.value)}
                    className="px-2 py-1 rounded-lg border border-white/15 text-[11px] font-bold bg-[#0A0D0B] text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#0A0D0B] rounded-xl p-3 border border-white/10">
                  <div className="text-[10px] font-bold text-zinc-400">
                    {restockDate === todayKey
                      ? 'ဒီနေ့ ဖြည့်ထားသော အရေအတွက်'
                      : restockDate === yesterdayKey
                        ? 'မနေ့က ဖြည့်ထားသော အရေအတွက်'
                        : `${restockDate} ဖြည့်ထားသော အရေအတွက်`}
                  </div>
                  <div className="text-lg font-extrabold text-lime-400 mt-0.5">
                    +{dailyRestockSummary.totalQty} ခု
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {dailyRestockSummary.itemsList.length} မျိုး ({dailyRestockSummary.entriesCount} ကြိမ်)
                  </div>
                </div>
                <div className="bg-[#0A0D0B] rounded-xl p-3 border border-lime-400/25">
                  <div className="text-[10px] font-bold text-lime-300">
                    {restockDate === todayKey
                      ? 'ဒီနေ့ ဖြည့်လိုက်သော ပိုက်ဆံ'
                      : restockDate === yesterdayKey
                        ? 'မနေ့က ဖြည့်လိုက်သော ပိုက်ဆံ'
                        : `${restockDate} ဖြည့်လိုက်သော ပိုက်ဆံ`}
                  </div>
                  <div className="text-lg font-extrabold text-white mt-0.5">
                    {formatMMK(dailyRestockSummary.totalCostValue)}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    အရင်းဈေး စုစုပေါင်း (အမြတ်မပါ)
                  </div>
                </div>
              </div>

              {dailyRestockSummary.itemsList.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-3">
                  {restockDate === todayKey
                    ? 'ဒီနေ့'
                    : restockDate === yesterdayKey
                      ? 'မနေ့က'
                      : restockDate}{' '}
                  တွင် ပစ္စည်းထပ်ဖြည့်ထားခြင်း မရှိသေးပါ။
                </p>
              ) : (
                <div className="divide-y divide-white/10 max-h-56 overflow-y-auto">
                  {dailyRestockSummary.itemsList.map((r) => (
                    <div
                      key={r.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span>{r.emoji}</span>
                        <span className="font-bold text-white truncate">{r.name}</span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="px-2 py-0.5 rounded-lg bg-lime-400/15 text-lime-300 font-extrabold">
                          +{r.qty} ခု
                        </span>
                        <span className="font-bold text-zinc-200 w-20 text-right">
                          {formatMMK(r.costValue)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Daily Restock History (tap any past date to view that day's restock) */}
              {dailyRestockSummary.history.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="text-[10px] font-bold text-zinc-400">
                    နေ့ရက်အလိုက် ဖြည့်ခဲ့သော မှတ်တမ်းများ (နှိပ်ပြီး ကြည့်နိုင်)
                  </div>
                  {dailyRestockSummary.history.slice(0, 14).map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setRestockDate(d.date)}
                      className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 text-[11px] transition cursor-pointer ${
                        restockDate === d.date
                          ? 'bg-lime-400/10 border-lime-400/45'
                          : 'bg-[#0A0D0B] border-white/5 hover:border-white/20'
                      }`}
                    >
                      <span className="font-extrabold text-white">
                        📅 {d.date}{' '}
                        {d.date === todayKey
                          ? '(ဒီနေ့)'
                          : d.date === yesterdayKey
                            ? '(မနေ့က)'
                            : ''}
                      </span>
                      <div className="flex items-center gap-3 shrink-0 font-bold">
                        <span className="text-lime-400">+{d.totalQty} ခု</span>
                        <span className="text-zinc-200 w-20 text-right">
                          {formatMMK(d.costValue)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Top-Selling Items with 3-Level Colored Star Ratings */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <span>အရောင်းရဆုံး မုန့်များ (Star Level)</span>
                  </h3>
                  <div className="flex flex-wrap gap-2 mt-1 text-[10px] font-bold">
                    <span className="text-amber-400">★★★ Level 3 (အရောင်းရဆုံး)</span>
                    <span className="text-lime-400">★★ Level 2 (ရောင်းအားကောင်း)</span>
                    <span className="text-sky-400">★ Level 1 (ပုံမှန်)</span>
                  </div>
                </div>

                <div className="flex gap-1">
                  {[
                    { id: 'week', label: 'ဒီအပတ်' },
                    { id: 'month', label: 'ဒီလ' },
                    { id: 'all', label: 'အားလုံး' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setTopPeriod(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                        topPeriod === p.id
                          ? 'bg-lime-400 text-black'
                          : 'bg-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {topSellers.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">
                  ဒီအချိန်အတွင်း ရောင်းထားသော စာရင်းမရှိသေးပါ။
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {topSellers.map((row) => {
                    const starBadge =
                      row.level === 3
                        ? {
                            stars: '★★★',
                            cls: 'bg-amber-400/15 text-amber-300 border-amber-400/40',
                          }
                        : row.level === 2
                          ? {
                              stars: '★★',
                              cls: 'bg-lime-400/15 text-lime-300 border-lime-400/40',
                            }
                          : {
                              stars: '★',
                              cls: 'bg-sky-400/15 text-sky-300 border-sky-400/40',
                            }
                    return (
                      <div
                        key={row.id}
                        className="p-2.5 rounded-xl bg-[#0A0D0B] border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[11px] font-extrabold text-zinc-500 w-5 text-center shrink-0">
                            #{row.rank}
                          </span>
                          <span className="text-xl shrink-0">{row.emoji}</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-xs sm:text-sm text-white truncate">
                                {row.name}
                              </span>
                              <span
                                className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full border shrink-0 ${starBadge.cls}`}
                              >
                                {starBadge.stars}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">
                              ရောင်းရ: <span className="font-bold text-white">{row.soldQty} ခု</span>
                              {row.stock !== null && (
                                <span
                                  className={`ml-2 font-bold ${
                                    row.stock <= 0
                                      ? 'text-rose-400'
                                      : row.stock <= 3
                                        ? 'text-amber-300'
                                        : 'text-zinc-400'
                                  }`}
                                >
                                  · {row.stock <= 0 ? 'ကုန်ပြီ' : `ကျန် ${row.stock}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-extrabold text-lime-400">
                            {formatMMK(row.revenue)}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* 3. Stock Inflow & Outflow History Log */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
                  <ArrowLeftRight className="w-4 h-4 text-lime-400" />
                  <span>မုန့်အဝင် / အထွက် မှတ်တမ်း</span>
                </h3>
                <div className="flex gap-1.5 text-[11px] font-extrabold">
                  <span className="px-2 py-0.5 rounded-lg bg-lime-400/15 text-lime-300 border border-lime-400/30">
                    အဝင် +{ledgerData.totalIn}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    အထွက် -{ledgerData.totalOut}
                  </span>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="မုန့်နာမည် (ဥပမာ - အာလူးကြော်) ရှာကြည့်မယ်..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0A0D0B] border border-white/10 focus:border-lime-400/60 outline-none text-xs text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1">
                  {[
                    { id: 'all', label: 'အားလုံး' },
                    { id: 'in', label: 'အဝင် (+)' },
                    { id: 'out', label: 'အထွက် (-)' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setLogFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                        logFilter === f.id
                          ? 'bg-lime-400 text-black'
                          : 'bg-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  {[
                    { id: 'all', label: 'ရက်အားလုံး' },
                    { id: 'today', label: 'ဒီနေ့' },
                  ].map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setLogDateFilter(d.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                        logDateFilter === d.id
                          ? 'bg-white text-black'
                          : 'bg-white/5 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                  <input
                    type="date"
                    value={logCustomDate}
                    onChange={(e) => {
                      setLogCustomDate(e.target.value)
                      setLogDateFilter('custom')
                    }}
                    className="px-2 py-1 rounded-lg border border-white/15 text-[11px] font-bold bg-[#0A0D0B] text-white"
                  />
                </div>
              </div>

              {ledgerData.filtered.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">
                  အဝင်/အထွက် မှတ်တမ်း မရှိသေးပါ။
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto pr-0.5">
                  {ledgerData.filtered.slice(0, 120).map((log) => {
                    const isIn = log.changeQty > 0
                    return (
                      <div
                        key={log.id}
                        className="p-2.5 rounded-xl bg-[#0A0D0B] border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isIn
                                ? 'bg-lime-400/15 text-lime-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {isIn ? (
                              <ArrowDownLeft className="w-4 h-4" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm">{log.emoji}</span>
                              <span className="font-bold text-xs text-white truncate">
                                {log.itemName}
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-0.5 truncate">
                              {toLocalDateKey(log.createdAt)} · {formatTime(log.createdAt)} · {log.note}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-xs font-extrabold ${
                              isIn ? 'text-lime-400' : 'text-rose-400'
                            }`}
                          >
                            {isIn ? `+${log.changeQty}` : log.changeQty} ခု
                          </div>
                          {log.prevStock !== null && log.newStock !== null && (
                            <div className="text-[10px] text-zinc-500">
                              {log.prevStock} → {log.newStock}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 4: ACCOUNTING REPORT + PASSCODE PROFIT VAULT ================= */}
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
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setReportDate(todayKey)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      reportDate === todayKey
                        ? 'bg-lime-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    ဒီနေ့
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportDate(yesterdayKey)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                      reportDate === yesterdayKey
                        ? 'bg-lime-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    မနေ့က
                  </button>
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-white/15 text-xs font-bold bg-[#0A0D0B] text-white"
                  />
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

            {/* Public Sales Cards (Revenue + Unpaid Credit) */}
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

              <button
                type="button"
                onClick={() => {
                  setCreditTab('unpaid')
                  document
                    .getElementById('credit-buyers-section')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
                className="bg-amber-400/10 hover:bg-amber-400/15 rounded-2xl p-4 border border-amber-400/30 text-left transition cursor-pointer"
              >
                <div className="text-[11px] font-bold text-amber-300 flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5" /> အကြွေးကျန်
                  </span>
                  <span className="text-[10px] text-amber-200/80">ကြည့်မယ် ↓</span>
                </div>
                <div className="text-xl font-extrabold text-amber-300 mt-1">
                  {formatMMK(creditLedger.totalAllUnpaid)}
                </div>
                <div className="text-[11px] text-amber-200/70 mt-0.5">
                  {creditLedger.unpaidBuyersCount} ဦး ({creditLedger.unpaidCount} ကြိမ်)
                </div>
              </button>
            </div>

            {/* Dedicated Credit Buyers List (အကြွေးဝယ်ထားသူများ သီးသန့်စာရင်း) */}
            <div
              id="credit-buyers-section"
              className="bg-[#131815] rounded-2xl p-4 border border-amber-400/35 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-amber-400" />
                    <span>အကြွေးဝယ်ထားသူများ စာရင်း (သီးသန့်)</span>
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    ဘယ်သူတွေ ဘာဝယ်ထားပြီး ဘယ်လောက်ကျန်လဲ သီးသန့်ကြည့်နိုင်
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCreditTab('unpaid')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      creditTab === 'unpaid'
                        ? 'bg-amber-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    မရှင်းရသေး ({creditLedger.unpaidCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreditTab('paid')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                      creditTab === 'paid'
                        ? 'bg-lime-400 text-black'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    ရှင်းပြီးသား ({creditLedger.paidCount})
                  </button>
                </div>
              </div>

              {creditLedger.activeCount > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={creditSearch}
                    onChange={(e) => setCreditSearch(e.target.value)}
                    placeholder="ဝယ်သူနာမည် / အခန်း / မုန့်အမည် ရှာကြည့်မယ်..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0A0D0B] border border-white/10 focus:border-amber-400/60 outline-none text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
              )}

              {creditLedger.groups.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-4">
                  {creditTab === 'unpaid'
                    ? 'မရှင်းရသေးသော အကြွေးဝယ်သူ မရှိပါ 🎉'
                    : 'ရှင်းပြီးသား အကြွေးမှတ်တမ်း မရှိသေးပါ။'}
                </p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-0.5">
                  {creditLedger.groups.map((group) => (
                    <div
                      key={group.buyerName}
                      className="rounded-2xl bg-[#0A0D0B] border border-amber-400/25 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-xs sm:text-sm text-white truncate">
                            👤 {group.buyerName}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {group.count} ကြိမ် · နောက်ဆုံး: {toLocalDateKey(group.latestAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-sm font-extrabold ${
                              creditTab === 'unpaid'
                                ? 'text-amber-300'
                                : 'text-lime-400'
                            }`}
                          >
                            {formatMMK(group.totalAmount)}
                          </span>
                          {creditTab === 'unpaid' && group.sales.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleMarkBuyerAllPaid(
                                  group.sales.map((x) => x.id),
                                  group.buyerName
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-lime-400 hover:bg-lime-300 text-black text-[10px] font-extrabold cursor-pointer"
                            >
                              အကုန်ရှင်းပြီး
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-white/10 border-t border-white/10 pt-1.5 space-y-1.5">
                        {group.sales.map((s) => (
                          <div
                            key={s.id}
                            className="pt-1.5 first:pt-0 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="text-zinc-200 font-medium">
                                {(s.items || [])
                                  .map((i) => `${i.name} × ${i.qty}`)
                                  .join('၊ ')}
                              </div>
                              <div className="text-[10px] text-zinc-500">
                                📅 {toLocalDateKey(s.createdAt)} · {formatTime(s.createdAt)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-bold text-white">
                                {formatMMK(s.totalRevenue)}
                              </span>
                              {!s.isPaid && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(s.id)}
                                  className="px-2 py-1 rounded-lg bg-lime-400/20 hover:bg-lime-400/30 border border-lime-400/40 text-lime-300 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> ရှင်းပြီး
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dedicated Daily Payment Method Breakdown (လက်ငင်း / KPay / အကြွေး သီးသန့်စာရင်း) */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-white">
                  💳 ငွေချေပုံစံအလိုက် Total (သီးသန့်စာရင်း)
                </h3>
                <span className="text-[10px] font-bold text-zinc-400">
                  {reportScope === 'daily'
                    ? reportDate
                    : reportScope === 'monthly'
                      ? reportMonth
                      : 'အားလုံး'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#0A0D0B] rounded-xl p-3 border border-lime-400/25">
                  <div className="text-[10px] font-bold text-lime-300">
                    လက်ငင်း Total
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-white mt-1">
                    {formatMMK(reportData.cashTotal)}
                  </div>
                </div>
                <div className="bg-[#0A0D0B] rounded-xl p-3 border border-sky-400/25">
                  <div className="text-[10px] font-bold text-sky-300">
                    KPay/Wave Total
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-sky-300 mt-1">
                    {formatMMK(reportData.kpayTotal)}
                  </div>
                </div>
                <div className="bg-[#0A0D0B] rounded-xl p-3 border border-amber-400/25">
                  <div className="text-[10px] font-bold text-amber-300">
                    အကြွေး Total
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-amber-300 mt-1">
                    {formatMMK(reportData.creditTotal)}
                  </div>
                </div>
              </div>

              {reportData.dailyPaymentHistory.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5 max-h-48 overflow-y-auto">
                  <div className="text-[10px] font-bold text-zinc-400">
                    နေ့ရက်အလိုက် မှတ်တမ်း (နှိပ်ပြီး ကြည့်နိုင်)
                  </div>
                  {reportData.dailyPaymentHistory.slice(0, 14).map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => {
                        setReportScope('daily')
                        setReportDate(d.date)
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl border text-left flex flex-wrap items-center justify-between gap-2 text-[11px] transition cursor-pointer ${
                        reportScope === 'daily' && reportDate === d.date
                          ? 'bg-lime-400/10 border-lime-400/40'
                          : 'bg-[#0A0D0B] border-white/5 hover:border-white/20'
                      }`}
                    >
                      <span className="font-extrabold text-white">
                        {d.date} {d.date === todayKey ? '(ဒီနေ့)' : ''}
                      </span>
                      <div className="flex flex-wrap gap-2 text-[10px] font-bold">
                        <span className="text-lime-300">လက်ငင်း: {formatMMK(d.cash)}</span>
                        <span className="text-sky-300">KPay: {formatMMK(d.kpay)}</span>
                        <span className="text-amber-300">ကြွေး: {formatMMK(d.credit)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Dedicated Shopping Day General Expenses Record (ပစ္စည်းသွားဝယ်တဲ့နေ့ ထွေထွေသုံးစရိတ်) */}
            <div className="bg-[#131815] rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-rose-400" />
                    <span>ထွေထွေသုံးစရိတ် မှတ်တမ်း</span>
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    ပစ္စည်းသွားဝယ်တဲ့နေ့ ဆီဖိုး၊ အိတ်ဖိုး စသည့် စရိတ်များ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExpenseForm({
                      expenseDate: reportScope === 'daily' ? reportDate : todayKey,
                      title: '',
                      amount: '',
                      note: '',
                    })
                    setExpenseModalOpen(true)
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-rose-200 text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>စရိတ်မှတ်မယ်</span>
                </button>
              </div>

              <div className="bg-[#0A0D0B] rounded-xl p-3 border border-rose-500/25 flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-300">
                  စုစုပေါင်း ထွေထွေသုံးစရိတ် ({reportData.scopedExpenses.length} ကြိမ်)
                </span>
                <span className="text-base font-extrabold text-rose-400">
                  -{formatMMK(reportData.totalExpenses)}
                </span>
              </div>

              {reportData.scopedExpenses.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-3">
                  ထွေထွေသုံးစရိတ် မှတ်ထားခြင်း မရှိသေးပါ။
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {reportData.scopedExpenses.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-2.5 rounded-xl bg-[#0A0D0B] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-white truncate">
                          {ex.title}
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-0.5">
                          📅 {ex.expenseDate}
                          {ex.note ? ` · ${ex.note}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-extrabold text-rose-400">
                          -{formatMMK(ex.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(ex.id)}
                          className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          title="ဖျက်မယ်"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
                    onClick={() =>
                      exportFullBackupJSON(shop, items, sales, stockLogs, expenses)
                    }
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

      {/* Bottom Navigation Bar (4 Tabs) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#0D110E]/95 backdrop-blur-xl border-t border-white/10">
        <div className="max-w-3xl mx-auto px-3 py-2 grid grid-cols-4 gap-1.5">
          {[
            { id: 'sell', label: 'အရောင်းမှတ်', icon: ShoppingBag },
            { id: 'stock', label: 'ပစ္စည်းစာရင်း', icon: Package },
            { id: 'ledger', label: 'ဝင်/ထွက် ★', icon: ArrowLeftRight },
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

      {/* Add Expense Modal (ပစ္စည်းသွားဝယ်တဲ့နေ့ ထွေထွေသုံးစရိတ်) */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddExpense}
            className="bg-[#121714] border border-rose-400/35 w-full max-w-sm rounded-3xl p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-white flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-rose-400" />
                <span>ထွေထွေသုံးစရိတ် မှတ်ရန်</span>
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                နေ့စွဲ *
              </label>
              <input
                type="date"
                required
                value={expenseForm.expenseDate}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, expenseDate: e.target.value })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                ဘာအတွက် သုံးလိုက်လဲ *
              </label>
              <input
                type="text"
                required
                value={expenseForm.title}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, title: e.target.value })
                }
                placeholder="ဥပမာ - ဆိုင်ကယ်ဆီဖိုး / အိတ်ဖိုး / လမ်းစရိတ်"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-rose-400"
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                ကုန်ကျငွေ ပမာဏ (Ks) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={expenseForm.amount}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, amount: e.target.value })
                }
                placeholder="ဥပမာ - 3000"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                မှတ်ချက် (မထည့်လည်းရ)
              </label>
              <input
                type="text"
                value={expenseForm.note}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, note: e.target.value })
                }
                placeholder="ဥပမာ - ဈေးသွားဝယ်ရင်း ဆီဖြည့်"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 text-sm text-white outline-none focus:border-rose-400"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-zinc-300 font-bold text-sm cursor-pointer"
              >
                မလုပ်တော့ပါ
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-sm cursor-pointer"
              >
                ✓ စရိတ်သိမ်းမယ်
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Stock Inflow Modal (+ ထည့်) */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCustomRestockSubmit}
            className="bg-[#121714] border border-lime-400/35 w-full max-w-xs rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-2xl">{restockTarget.emoji || '🍪'}</span>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm text-white truncate">
                    {restockTarget.name}
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    လက်ရှိကျန်: {restockTarget.stock} ခု
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-1 rounded-full hover:bg-white/10 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                ထပ်ဖြည့်မည့် အရေအတွက် *
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                placeholder="ဥပမာ - 4"
                className="w-full text-center text-xl font-extrabold px-4 py-2.5 rounded-xl bg-[#0A0D0B] border border-white/15 focus:border-lime-400 text-white outline-none"
                autoFocus
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-400 block mb-1">
                မှတ်ချက် (မထည့်လည်းရ)
              </label>
              <input
                type="text"
                value={restockNote}
                onChange={(e) => setRestockNote(e.target.value)}
                placeholder="ဥပမာ - ထပ်ဝယ်ဖြည့်"
                className="w-full px-3.5 py-2 rounded-xl bg-[#0A0D0B] border border-white/15 text-xs text-white outline-none focus:border-lime-400"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-zinc-300 font-bold text-xs cursor-pointer"
              >
                မလုပ်တော့ပါ
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-extrabold text-xs cursor-pointer"
              >
                ✓ ထည့်မယ်
              </button>
            </div>
          </form>
        </div>
      )}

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
              className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 text-black font-extrabold text-sm shadow-[0_6px_20px_rgba(163,230,53,0.3)] cursor-pointer"
            >
              ✓ အရောင်းသိမ်းမယ် ({formatMMK(billRevenue)})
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
                className="flex-1 py-2.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-black font-extrabold text-sm cursor-pointer"
              >
                သိမ်းမယ်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
