import { supabase, isSupabaseConfigured } from './supabase'

const KEYS = {
  ITEMS: 'dorm_pos_items_v2',
  SALES: 'dorm_pos_sales_v2',
  SHOP: 'dorm_pos_shop_v2',
}

export const ITEM_CATEGORIES = [
  'အားလုံး',
  'မုန့်မျိုးစုံ',
  'ခေါက်ဆွဲ/အစားအစာ',
  'အအေး/ကော်ဖီ',
  'အသုံးအဆောင်',
]

export const QUICK_EMOJIS = [
  '🍜', '🍪', '🥤', '☕', '🍫', '🍟', '🧃', '🧴', '🧼', '🍬', '🥟', '🍰',
]

export const DEFAULT_SHOP = {
  name: 'ကျောင်းဆောင် မီနီဆိုင်လေး',
}

export function formatMMK(val) {
  return `${Number(val || 0).toLocaleString('en-US')} Ks`
}

export function toLocalDateKey(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date()
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function toLocalMonthKey(isoStr) {
  return toLocalDateKey(isoStr).slice(0, 7)
}

export function formatTime(isoStr) {
  const d = new Date(isoStr)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeLocal(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val))
    window.dispatchEvent(new Event('dorm-pos-local-update'))
  } catch (e) {
    console.error(e)
  }
}

// --- MAPPERS ---
function mapItemFromDb(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    costPrice: Number(row.cost_price || 0),
    sellPrice: Number(row.sell_price || 0),
    stock: Number(row.stock || 0),
    emoji: row.emoji || '🍪',
    createdAt: row.created_at,
  }
}

function mapSaleFromDb(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    paymentMethod: row.payment_method,
    isPaid: Boolean(row.is_paid),
    note: row.note || '',
    items: row.items || [],
    totalRevenue: Number(row.total_revenue || 0),
    totalCost: Number(row.total_cost || 0),
    totalProfit: Number(row.total_profit || 0),
  }
}

// --- SHOP ---
export async function fetchShop() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_shop')
      .select('*')
      .eq('id', 1)
      .single()
    if (!error && data) return { name: data.name }
  }
  return readLocal(KEYS.SHOP, DEFAULT_SHOP)
}

export async function updateShopName(name) {
  const clean = name.trim() || DEFAULT_SHOP.name
  if (isSupabaseConfigured) {
    await supabase
      .from('pos_shop')
      .update({ name: clean, updated_at: new Date().toISOString() })
      .eq('id', 1)
  } else {
    writeLocal(KEYS.SHOP, { name: clean })
  }
  return { name: clean }
}

// --- ITEMS ---
export async function fetchItems() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_items')
      .select('*')
      .order('created_at', { ascending: false })
    if (!error && data) return data.map(mapItemFromDb)
  }
  return readLocal(KEYS.ITEMS, [])
}

export async function upsertItem(item) {
  const id = item.id || `it_${Date.now()}`
  const dbRow = {
    id,
    name: item.name.trim(),
    category: item.category || 'မုန့်မျိုးစုံ',
    cost_price: Math.max(0, Number(item.costPrice) || 0),
    sell_price: Math.max(0, Number(item.sellPrice) || 0),
    stock: Math.max(0, Number(item.stock) || 0),
    emoji: item.emoji || '🍪',
  }

  if (isSupabaseConfigured) {
    const { error } = await supabase.from('pos_items').upsert(dbRow)
    if (error) throw error
  } else {
    const list = readLocal(KEYS.ITEMS, [])
    const mapped = mapItemFromDb({ ...dbRow, created_at: new Date().toISOString() })
    const exists = list.some((x) => x.id === id)
    writeLocal(
      KEYS.ITEMS,
      exists ? list.map((x) => (x.id === id ? mapped : x)) : [mapped, ...list]
    )
  }
}

export async function adjustItemStock(id, newStock) {
  const safeStock = Math.max(0, Number(newStock) || 0)
  if (isSupabaseConfigured) {
    await supabase.from('pos_items').update({ stock: safeStock }).eq('id', id)
  } else {
    const list = readLocal(KEYS.ITEMS, [])
    writeLocal(
      KEYS.ITEMS,
      list.map((x) => (x.id === id ? { ...x, stock: safeStock } : x))
    )
  }
}

export async function removeItem(id) {
  if (isSupabaseConfigured) {
    await supabase.from('pos_items').delete().eq('id', id)
  } else {
    const list = readLocal(KEYS.ITEMS, [])
    writeLocal(
      KEYS.ITEMS,
      list.filter((x) => x.id !== id)
    )
  }
}

// --- SALES ---
export async function fetchSales() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_sales')
      .select('*')
      .order('created_at', { ascending: false })
    if (!error && data) return data.map(mapSaleFromDb)
  }
  return readLocal(KEYS.SALES, [])
}

export async function recordSale(sale, currentItems) {
  const dbRow = {
    id: sale.id || `sale_${Date.now()}`,
    created_at: sale.createdAt || new Date().toISOString(),
    payment_method: sale.paymentMethod,
    is_paid: Boolean(sale.isPaid),
    note: sale.note || '',
    items: sale.items || [],
    total_revenue: Number(sale.totalRevenue || 0),
    total_cost: Number(sale.totalCost || 0),
    total_profit: Number(sale.totalProfit || 0),
  }

  if (isSupabaseConfigured) {
    const { error } = await supabase.from('pos_sales').insert(dbRow)
    if (error) throw error
    // Deduct stock for each sold item
    for (const sold of sale.items || []) {
      const existing = currentItems.find((x) => x.id === sold.id)
      if (existing) {
        const nextStock = Math.max(0, Number(existing.stock || 0) - Number(sold.qty || 0))
        await supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
      }
    }
  } else {
    const sales = readLocal(KEYS.SALES, [])
    writeLocal(KEYS.SALES, [mapSaleFromDb(dbRow), ...sales])
    const nextItems = currentItems.map((it) => {
      const sold = (sale.items || []).find((x) => x.id === it.id)
      if (!sold) return it
      return { ...it, stock: Math.max(0, Number(it.stock || 0) - Number(sold.qty || 0)) }
    })
    writeLocal(KEYS.ITEMS, nextItems)
  }
}

export async function deleteSaleAndRestoreStock(sale, currentItems) {
  if (isSupabaseConfigured) {
    await supabase.from('pos_sales').delete().eq('id', sale.id)
    for (const sold of sale.items || []) {
      const existing = currentItems.find((x) => x.id === sold.id)
      if (existing) {
        const nextStock = Number(existing.stock || 0) + Number(sold.qty || 0)
        await supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
      }
    }
  } else {
    const sales = readLocal(KEYS.SALES, [])
    writeLocal(
      KEYS.SALES,
      sales.filter((s) => s.id !== sale.id)
    )
    const restored = currentItems.map((it) => {
      const sold = (sale.items || []).find((x) => x.id === it.id)
      if (!sold) return it
      return { ...it, stock: Number(it.stock || 0) + Number(sold.qty || 0) }
    })
    writeLocal(KEYS.ITEMS, restored)
  }
}

export async function markSalePaid(saleId) {
  if (isSupabaseConfigured) {
    await supabase
      .from('pos_sales')
      .update({ is_paid: true, payment_method: 'လက်ငင်း (ရှင်းပြီး)' })
      .eq('id', saleId)
  } else {
    const sales = readLocal(KEYS.SALES, [])
    writeLocal(
      KEYS.SALES,
      sales.map((s) =>
        s.id === saleId
          ? { ...s, isPaid: true, paymentMethod: 'လက်ငင်း (ရှင်းပြီး)' }
          : s
      )
    )
  }
}

// --- REALTIME SUBSCRIPTION ---
export function subscribePosAll(onChange) {
  if (isSupabaseConfigured) {
    const channel = supabase
      .channel('dorm-pos-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_shop' }, () =>
        onChange()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_items' }, () =>
        onChange()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_sales' }, () =>
        onChange()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }

  const handler = () => onChange()
  window.addEventListener('storage', handler)
  window.addEventListener('dorm-pos-local-update', handler)
  return () => {
    window.removeEventListener('storage', handler)
    window.removeEventListener('dorm-pos-local-update', handler)
  }
}

// --- CSV EXPORT ---
export function exportSalesCSV(sales, filename = 'dorm-shop-sales.csv') {
  const headers = [
    'Date',
    'Time',
    'Items',
    'Payment',
    'Note',
    'Total Revenue (Ks)',
    'Total Cost (Ks)',
    'Net Profit (Ks)',
  ]
  const rows = sales.map((s) => {
    const itemSummary = (s.items || [])
      .map((i) => `${i.name} x${i.qty}`)
      .join(' | ')
    return [
      toLocalDateKey(s.createdAt),
      formatTime(s.createdAt),
      `"${itemSummary.replace(/"/g, '""')}"`,
      s.paymentMethod,
      `"${(s.note || '').replace(/"/g, '""')}"`,
      s.totalRevenue,
      s.totalCost,
      s.totalProfit,
    ].join(',')
  })

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
