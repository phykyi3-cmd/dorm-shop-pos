import { supabase, isSupabaseConfigured } from './supabase'

// IMPORTANT: NEVER change these v1 keys so existing device data is preserved across all updates!
const KEYS = {
  ITEMS: 'dorm_pos_items_v1',
  SALES: 'dorm_pos_sales_v1',
  SHOP: 'dorm_pos_shop_v1',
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

// Bulletproof race-free migration: shares one Promise across all concurrent callers
// and self-heals whenever localStorage has items/sales while Cloud is empty!
let inFlightMigration = null
export function ensureLocalMigratedToCloud() {
  if (!isSupabaseConfigured) return Promise.resolve()
  if (inFlightMigration) return inFlightMigration

  inFlightMigration = (async () => {
    const localItems = readLocal(KEYS.ITEMS, [])
    const localSales = readLocal(KEYS.SALES, [])
    const localShop = readLocal(KEYS.SHOP, null)

    if (localItems.length === 0 && localSales.length === 0) {
      return
    }

    try {
      const [{ data: cloudItems }, { data: cloudSales }] = await Promise.all([
        supabase.from('pos_items').select('id').limit(1),
        supabase.from('pos_sales').select('id').limit(1),
      ])

      if ((!cloudItems || cloudItems.length === 0) && localItems.length > 0) {
        if (localShop?.name) {
          await supabase
            .from('pos_shop')
            .update({ name: localShop.name, updated_at: new Date().toISOString() })
            .eq('id', 1)
        }
        const rows = localItems.map((it) => ({
          id: String(it.id),
          name: String(it.name || ''),
          category: it.category || 'မုန့်မျိုးစုံ',
          cost_price: Number(it.costPrice || 0),
          sell_price: Number(it.sellPrice || 0),
          stock: Number(it.stock || 0),
          emoji: it.emoji || '🍪',
        }))
        const { error } = await supabase.from('pos_items').upsert(rows)
        if (error) console.error('pos_items migration error:', error)
      }

      if ((!cloudSales || cloudSales.length === 0) && localSales.length > 0) {
        const sRows = localSales.map((s) => ({
          id: String(s.id),
          created_at: s.createdAt || new Date().toISOString(),
          payment_method: s.paymentMethod || 'လက်ငင်း',
          is_paid: Boolean(s.isPaid ?? true),
          note: s.note || '',
          items: s.items || [],
          total_revenue: Number(s.totalRevenue || 0),
          total_cost: Number(s.totalCost || 0),
          total_profit: Number(s.totalProfit || 0),
        }))
        const { error } = await supabase.from('pos_sales').upsert(sRows)
        if (error) console.error('pos_sales migration error:', error)
      }
    } catch (e) {
      console.error('Migration error (local data kept intact):', e)
    } finally {
      inFlightMigration = null
    }
  })()

  return inFlightMigration
}

// --- SHOP ---
export async function fetchShop() {
  await ensureLocalMigratedToCloud()
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_shop')
      .select('*')
      .eq('id', 1)
      .single()
    if (!error && data) {
      writeLocal(KEYS.SHOP, { name: data.name })
      return { name: data.name }
    }
  }
  return readLocal(KEYS.SHOP, DEFAULT_SHOP)
}

export async function updateShopName(name) {
  const clean = name.trim() || DEFAULT_SHOP.name
  writeLocal(KEYS.SHOP, { name: clean })
  if (isSupabaseConfigured) {
    await supabase
      .from('pos_shop')
      .update({ name: clean, updated_at: new Date().toISOString() })
      .eq('id', 1)
  }
  return { name: clean }
}

// --- ITEMS ---
export async function fetchItems() {
  await ensureLocalMigratedToCloud()
  const localItems = readLocal(KEYS.ITEMS, [])
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_items')
      .select('*')
      .order('created_at', { ascending: false })
    if (!error && data) {
      const mapped = data.map(mapItemFromDb)
      // Safety net: NEVER hide existing local items behind an empty cloud response
      if (mapped.length === 0 && localItems.length > 0) {
        return localItems
      }
      if (mapped.length > 0) writeLocal(KEYS.ITEMS, mapped)
      return mapped
    }
  }
  return localItems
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

  const list = readLocal(KEYS.ITEMS, [])
  const mapped = mapItemFromDb({ ...dbRow, created_at: new Date().toISOString() })
  const exists = list.some((x) => x.id === id)
  writeLocal(
    KEYS.ITEMS,
    exists ? list.map((x) => (x.id === id ? mapped : x)) : [mapped, ...list]
  )

  if (isSupabaseConfigured) {
    const { error } = await supabase.from('pos_items').upsert(dbRow)
    if (error) throw error
  }
}

export async function adjustItemStock(id, newStock) {
  const safeStock = Math.max(0, Number(newStock) || 0)
  const list = readLocal(KEYS.ITEMS, [])
  writeLocal(
    KEYS.ITEMS,
    list.map((x) => (x.id === id ? { ...x, stock: safeStock } : x))
  )
  if (isSupabaseConfigured) {
    await supabase.from('pos_items').update({ stock: safeStock }).eq('id', id)
  }
}

export async function removeItem(id) {
  const list = readLocal(KEYS.ITEMS, [])
  writeLocal(
    KEYS.ITEMS,
    list.filter((x) => x.id !== id)
  )
  if (isSupabaseConfigured) {
    await supabase.from('pos_items').delete().eq('id', id)
  }
}

// --- SALES ---
export async function fetchSales() {
  await ensureLocalMigratedToCloud()
  const localSales = readLocal(KEYS.SALES, [])
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('pos_sales')
      .select('*')
      .order('created_at', { ascending: false })
    if (!error && data) {
      const mapped = data.map(mapSaleFromDb)
      if (mapped.length === 0 && localSales.length > 0) {
        return localSales
      }
      if (mapped.length > 0) writeLocal(KEYS.SALES, mapped)
      return mapped
    }
  }
  return localSales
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

  const sales = readLocal(KEYS.SALES, [])
  writeLocal(KEYS.SALES, [mapSaleFromDb(dbRow), ...sales])
  const nextItems = currentItems.map((it) => {
    const sold = (sale.items || []).find((x) => x.id === it.id)
    if (!sold) return it
    return { ...it, stock: Math.max(0, Number(it.stock || 0) - Number(sold.qty || 0)) }
  })
  writeLocal(KEYS.ITEMS, nextItems)

  if (isSupabaseConfigured) {
    const { error } = await supabase.from('pos_sales').insert(dbRow)
    if (error) throw error
    for (const sold of sale.items || []) {
      const existing = currentItems.find((x) => x.id === sold.id)
      if (existing) {
        const nextStock = Math.max(0, Number(existing.stock || 0) - Number(sold.qty || 0))
        await supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
      }
    }
  }
}

export async function deleteSaleAndRestoreStock(sale, currentItems) {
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

  if (isSupabaseConfigured) {
    await supabase.from('pos_sales').delete().eq('id', sale.id)
    for (const sold of sale.items || []) {
      const existing = currentItems.find((x) => x.id === sold.id)
      if (existing) {
        const nextStock = Number(existing.stock || 0) + Number(sold.qty || 0)
        await supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
      }
    }
  }
}

export async function markSalePaid(saleId) {
  const sales = readLocal(KEYS.SALES, [])
  writeLocal(
    KEYS.SALES,
    sales.map((s) =>
      s.id === saleId
        ? { ...s, isPaid: true, paymentMethod: 'လက်ငင်း (ရှင်းပြီး)' }
        : s
    )
  )
  if (isSupabaseConfigured) {
    await supabase
      .from('pos_sales')
      .update({ is_paid: true, payment_method: 'လက်ငင်း (ရှင်းပြီး)' })
      .eq('id', saleId)
  }
}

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

// --- PERMANENT JSON BACKUP & RESTORE ---
export function exportFullBackupJSON(shop, items, sales) {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    shop,
    items,
    sales,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `dorm-shop-backup-${toLocalDateKey()}.json`
  link.click()
  URL.revokeObjectURL(url)
}

export async function restoreFullBackupJSON(backupData) {
  if (!backupData || !Array.isArray(backupData.items)) {
    throw new Error('Invalid backup file')
  }
  const shop = backupData.shop?.name ? backupData.shop : DEFAULT_SHOP
  const items = backupData.items || []
  const sales = backupData.sales || []

  writeLocal(KEYS.SHOP, shop)
  writeLocal(KEYS.ITEMS, items)
  writeLocal(KEYS.SALES, sales)

  if (isSupabaseConfigured) {
    await supabase
      .from('pos_shop')
      .update({ name: shop.name, updated_at: new Date().toISOString() })
      .eq('id', 1)

    if (items.length > 0) {
      await supabase.from('pos_items').upsert(
        items.map((it) => ({
          id: String(it.id),
          name: String(it.name || ''),
          category: it.category || 'မုန့်မျိုးစုံ',
          cost_price: Number(it.costPrice || 0),
          sell_price: Number(it.sellPrice || 0),
          stock: Number(it.stock || 0),
          emoji: it.emoji || '🍪',
        }))
      )
    }
    if (sales.length > 0) {
      await supabase.from('pos_sales').upsert(
        sales.map((s) => ({
          id: String(s.id),
          created_at: s.createdAt || new Date().toISOString(),
          payment_method: s.paymentMethod || 'လက်ငင်း',
          is_paid: Boolean(s.isPaid ?? true),
          note: s.note || '',
          items: s.items || [],
          total_revenue: Number(s.totalRevenue || 0),
          total_cost: Number(s.totalCost || 0),
          total_profit: Number(s.totalProfit || 0),
        }))
      )
    }
  }
}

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
