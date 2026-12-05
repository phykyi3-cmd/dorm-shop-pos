import { supabase, isSupabaseConfigured } from './supabase'

// IMPORTANT: NEVER change these v1 keys so existing device data is preserved across all updates!
const KEYS = {
  ITEMS: 'dorm_pos_items_v1',
  SALES: 'dorm_pos_sales_v1',
  SHOP: 'dorm_pos_shop_v1',
  LEGACY_ITEMS_V2: 'dorm_pos_items_v2',
  LEGACY_SALES_V2: 'dorm_pos_sales_v2',
  LEGACY_SHOP_V2: 'dorm_pos_shop_v2',
  KNOWN_ITEM_IDS: 'dorm_pos_known_item_ids_v1',
  KNOWN_SALE_IDS: 'dorm_pos_known_sale_ids_v1',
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

const MYANMAR_DIGITS = {
  '၀': '0',
  '၁': '1',
  '၂': '2',
  '၃': '3',
  '၄': '4',
  '၅': '5',
  '၆': '6',
  '၇': '7',
  '၈': '8',
  '၉': '9',
}

export function normalizeDigits(val) {
  return String(val ?? '')
    .replace(/[၀-၉]/g, (d) => MYANMAR_DIGITS[d] ?? d)
    .replace(/[,\s]/g, '')
    .trim()
}

export function toSafeInt(val) {
  const normalized = normalizeDigits(val)
  if (!normalized) return 0
  const n = Math.round(Number(normalized))
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(n, 2000000000)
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
  } catch (e) {
    console.error('localStorage write error:', e)
  }
}

function mergeById(primary, secondary) {
  const map = new Map()
  for (const x of [...(primary || []), ...(secondary || [])]) {
    if (x && x.id && !map.has(String(x.id))) {
      map.set(String(x.id), { ...x, id: String(x.id) })
    }
  }
  return [...map.values()]
}

// Synchronous local readers for 0ms instant startup (never flash empty screen!)
export function getLocalShopInstant() {
  return readLocal(KEYS.SHOP, readLocal(KEYS.LEGACY_SHOP_V2, DEFAULT_SHOP))
}

export function getLocalItemsInstant() {
  const v1 = readLocal(KEYS.ITEMS, [])
  const v2 = readLocal(KEYS.LEGACY_ITEMS_V2, [])
  const merged = mergeById(v1, v2)
  if (v2.length > 0 && merged.length > v1.length) {
    writeLocal(KEYS.ITEMS, merged)
  }
  return merged
}

export function getLocalSalesInstant() {
  const v1 = readLocal(KEYS.SALES, [])
  const v2 = readLocal(KEYS.LEGACY_SALES_V2, [])
  const merged = mergeById(v1, v2)
  if (v2.length > 0 && merged.length > v1.length) {
    writeLocal(KEYS.SALES, merged)
  }
  return merged
}

function withTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Network timeout')), ms)
    ),
  ])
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

let inFlightMigration = null
export function ensureLocalMigratedToCloud() {
  if (!isSupabaseConfigured) return Promise.resolve()
  if (inFlightMigration) return inFlightMigration

  inFlightMigration = (async () => {
    const localItems = getLocalItemsInstant()
    const localSales = getLocalSalesInstant()
    const localShop = getLocalShopInstant()
    const knownItemIds = new Set(readLocal(KEYS.KNOWN_ITEM_IDS, []))
    const knownSaleIds = new Set(readLocal(KEYS.KNOWN_SALE_IDS, []))

    if (localItems.length === 0 && localSales.length === 0) {
      return
    }

    try {
      const [{ data: cloudItemRows }, { data: cloudSaleRows }] = await withTimeout(
        Promise.all([
          supabase.from('pos_items').select('id'),
          supabase.from('pos_sales').select('id'),
        ]),
        15000
      )

      const cloudItemIds = new Set((cloudItemRows || []).map((r) => r.id))
      const cloudSaleIds = new Set((cloudSaleRows || []).map((r) => r.id))

      const itemsToUpload = mergeById(
        localItems.filter(
          (it) => !cloudItemIds.has(String(it.id)) && !knownItemIds.has(String(it.id))
        ),
        []
      )

      if (itemsToUpload.length > 0) {
        if (localShop?.name && cloudItemIds.size === 0) {
          await withTimeout(
            supabase
              .from('pos_shop')
              .update({ name: localShop.name, updated_at: new Date().toISOString() })
              .eq('id', 1)
          )
        }
        const rows = itemsToUpload.map((it) => ({
          id: String(it.id),
          name: String(it.name || 'Unnamed').trim() || 'Unnamed',
          category: it.category || 'မုန့်မျိုးစုံ',
          cost_price: toSafeInt(it.costPrice),
          sell_price: toSafeInt(it.sellPrice),
          stock: toSafeInt(it.stock),
          emoji: it.emoji || '🍪',
        }))
        const { error } = await withTimeout(
          supabase.from('pos_items').upsert(rows),
          15000
        )
        if (!error) {
          rows.forEach((r) => knownItemIds.add(r.id))
          writeLocal(KEYS.KNOWN_ITEM_IDS, [...knownItemIds])
        } else {
          // Fallback: upload row-by-row so 1 problematic row never blocks others
          for (const r of rows) {
            const { error: singleErr } = await withTimeout(
              supabase.from('pos_items').upsert(r)
            )
            if (!singleErr) knownItemIds.add(r.id)
          }
          writeLocal(KEYS.KNOWN_ITEM_IDS, [...knownItemIds])
        }
      }

      const salesToUpload = mergeById(
        localSales.filter(
          (s) => !cloudSaleIds.has(String(s.id)) && !knownSaleIds.has(String(s.id))
        ),
        []
      )
      if (salesToUpload.length > 0) {
        const sRows = salesToUpload.map((s) => ({
          id: String(s.id),
          created_at: s.createdAt || new Date().toISOString(),
          payment_method: s.paymentMethod || 'လက်ငင်း',
          is_paid: Boolean(s.isPaid ?? true),
          note: s.note || '',
          items: Array.isArray(s.items) ? s.items : [],
          total_revenue: toSafeInt(s.totalRevenue),
          total_cost: toSafeInt(s.totalCost),
          total_profit: toSafeInt(s.totalProfit),
        }))
        const { error } = await withTimeout(
          supabase.from('pos_sales').upsert(sRows),
          15000
        )
        if (!error) {
          sRows.forEach((r) => knownSaleIds.add(r.id))
          writeLocal(KEYS.KNOWN_SALE_IDS, [...knownSaleIds])
        } else {
          for (const r of sRows) {
            const { error: singleErr } = await withTimeout(
              supabase.from('pos_sales').upsert(r)
            )
            if (!singleErr) knownSaleIds.add(r.id)
          }
          writeLocal(KEYS.KNOWN_SALE_IDS, [...knownSaleIds])
        }
      }
    } catch (e) {
      console.error('Migration check skipped (local data intact):', e)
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
    try {
      const { data, error } = await withTimeout(
        supabase.from('pos_shop').select('*').eq('id', 1).single()
      )
      if (!error && data) {
        writeLocal(KEYS.SHOP, { name: data.name })
        return { name: data.name }
      }
    } catch (e) {
      console.error('fetchShop fallback to local:', e)
    }
  }
  return getLocalShopInstant()
}

export async function updateShopName(name) {
  const clean = name.trim() || DEFAULT_SHOP.name
  writeLocal(KEYS.SHOP, { name: clean })
  if (isSupabaseConfigured) {
    try {
      await withTimeout(
        supabase
          .from('pos_shop')
          .update({ name: clean, updated_at: new Date().toISOString() })
          .eq('id', 1)
      )
    } catch (e) {
      console.error('updateShopName cloud error:', e)
    }
  }
  return { name: clean }
}

// --- ITEMS ---
export async function fetchItems() {
  await ensureLocalMigratedToCloud()
  const localItems = getLocalItemsInstant()
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('pos_items')
          .select('*')
          .order('created_at', { ascending: false })
      )
      if (!error && data) {
        const mapped = data.map(mapItemFromDb)
        const cloudIds = new Set(mapped.map((x) => x.id))
        const knownIds = new Set(readLocal(KEYS.KNOWN_ITEM_IDS, []))

        const unsyncedLocal = localItems.filter(
          (it) => !cloudIds.has(it.id) && !knownIds.has(it.id)
        )
        const merged = mergeById(unsyncedLocal, mapped)

        if (mapped.length > 0) {
          writeLocal(
            KEYS.KNOWN_ITEM_IDS,
            [...new Set([...knownIds, ...mapped.map((x) => x.id)])]
          )
          writeLocal(KEYS.ITEMS, merged)
        }
        return merged.length > 0 ? merged : localItems
      }
    } catch (e) {
      console.error('fetchItems fallback to local:', e)
    }
  }
  return localItems
}

export async function upsertItem(item) {
  const id = item.id || `it_${Date.now()}`
  const dbRow = {
    id,
    name: String(item.name || '').trim(),
    category: item.category || 'မုန့်မျိုးစုံ',
    cost_price: toSafeInt(item.costPrice),
    sell_price: toSafeInt(item.sellPrice),
    stock: toSafeInt(item.stock),
    emoji: item.emoji || '🍪',
  }

  const list = getLocalItemsInstant()
  const mapped = mapItemFromDb({ ...dbRow, created_at: new Date().toISOString() })
  const exists = list.some((x) => x.id === id)
  writeLocal(
    KEYS.ITEMS,
    exists ? list.map((x) => (x.id === id ? mapped : x)) : [mapped, ...list]
  )

  if (!isSupabaseConfigured) {
    return { cloudSynced: false, reason: 'local-only' }
  }

  try {
    const { error } = await withTimeout(supabase.from('pos_items').upsert(dbRow))
    if (error) {
      console.error('upsertItem cloud error:', error)
      return { cloudSynced: false, reason: error.message }
    }
    const known = new Set(readLocal(KEYS.KNOWN_ITEM_IDS, []))
    known.add(id)
    writeLocal(KEYS.KNOWN_ITEM_IDS, [...known])
    return { cloudSynced: true }
  } catch (e) {
    console.error('upsertItem network error:', e)
    return { cloudSynced: false, reason: e?.message || 'network' }
  }
}

export async function adjustItemStock(id, newStock) {
  const safeStock = toSafeInt(newStock)
  const list = getLocalItemsInstant()
  writeLocal(
    KEYS.ITEMS,
    list.map((x) => (x.id === id ? { ...x, stock: safeStock } : x))
  )
  if (isSupabaseConfigured) {
    try {
      await withTimeout(
        supabase.from('pos_items').update({ stock: safeStock }).eq('id', id)
      )
    } catch (e) {
      console.error('adjustItemStock cloud error:', e)
    }
  }
}

export async function removeItem(id) {
  const list = getLocalItemsInstant()
  writeLocal(
    KEYS.ITEMS,
    list.filter((x) => x.id !== id)
  )
  if (isSupabaseConfigured) {
    try {
      await withTimeout(supabase.from('pos_items').delete().eq('id', id))
    } catch (e) {
      console.error('removeItem cloud error:', e)
    }
  }
}

// --- SALES ---
export async function fetchSales() {
  await ensureLocalMigratedToCloud()
  const localSales = getLocalSalesInstant()
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('pos_sales')
          .select('*')
          .order('created_at', { ascending: false })
      )
      if (!error && data) {
        const mapped = data.map(mapSaleFromDb)
        const cloudIds = new Set(mapped.map((x) => x.id))
        const knownIds = new Set(readLocal(KEYS.KNOWN_SALE_IDS, []))

        const unsyncedLocal = localSales.filter(
          (s) => !cloudIds.has(s.id) && !knownIds.has(s.id)
        )
        const merged = mergeById(unsyncedLocal, mapped)

        if (mapped.length > 0) {
          writeLocal(
            KEYS.KNOWN_SALE_IDS,
            [...new Set([...knownIds, ...mapped.map((x) => x.id)])]
          )
          writeLocal(KEYS.SALES, merged)
        }
        return merged.length > 0 ? merged : localSales
      }
    } catch (e) {
      console.error('fetchSales fallback to local:', e)
    }
  }
  return localSales
}

export async function recordSale(sale, currentItems) {
  const id = sale.id || `sale_${Date.now()}`
  const dbRow = {
    id,
    created_at: sale.createdAt || new Date().toISOString(),
    payment_method: sale.paymentMethod,
    is_paid: Boolean(sale.isPaid),
    note: sale.note || '',
    items: sale.items || [],
    total_revenue: toSafeInt(sale.totalRevenue),
    total_cost: toSafeInt(sale.totalCost),
    total_profit: toSafeInt(sale.totalProfit),
  }

  const sales = getLocalSalesInstant()
  writeLocal(KEYS.SALES, [mapSaleFromDb(dbRow), ...sales])
  const nextItems = currentItems.map((it) => {
    const sold = (sale.items || []).find((x) => x.id === it.id)
    if (!sold) return it
    return { ...it, stock: Math.max(0, toSafeInt(it.stock) - toSafeInt(sold.qty)) }
  })
  writeLocal(KEYS.ITEMS, nextItems)

  if (!isSupabaseConfigured) {
    return { cloudSynced: false }
  }

  try {
    const { error } = await withTimeout(supabase.from('pos_sales').insert(dbRow))
    if (error) {
      console.error('recordSale cloud error:', error)
      return { cloudSynced: false }
    }
    const known = new Set(readLocal(KEYS.KNOWN_SALE_IDS, []))
    known.add(id)
    writeLocal(KEYS.KNOWN_SALE_IDS, [...known])

    for (const sold of sale.items || []) {
      const existing = currentItems.find((x) => x.id === sold.id)
      if (existing) {
        const nextStock = Math.max(0, toSafeInt(existing.stock) - toSafeInt(sold.qty))
        await withTimeout(
          supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
        )
      }
    }
    return { cloudSynced: true }
  } catch (e) {
    console.error('recordSale network error:', e)
    return { cloudSynced: false }
  }
}

export async function deleteSaleAndRestoreStock(sale, currentItems) {
  const sales = getLocalSalesInstant()
  writeLocal(
    KEYS.SALES,
    sales.filter((s) => s.id !== sale.id)
  )
  const restored = currentItems.map((it) => {
    const sold = (sale.items || []).find((x) => x.id === it.id)
    if (!sold) return it
    return { ...it, stock: toSafeInt(it.stock) + toSafeInt(sold.qty) }
  })
  writeLocal(KEYS.ITEMS, restored)

  if (isSupabaseConfigured) {
    try {
      await withTimeout(supabase.from('pos_sales').delete().eq('id', sale.id))
      for (const sold of sale.items || []) {
        const existing = currentItems.find((x) => x.id === sold.id)
        if (existing) {
          const nextStock = toSafeInt(existing.stock) + toSafeInt(sold.qty)
          await withTimeout(
            supabase.from('pos_items').update({ stock: nextStock }).eq('id', sold.id)
          )
        }
      }
    } catch (e) {
      console.error('deleteSale cloud error:', e)
    }
  }
}

export async function markSalePaid(saleId) {
  const sales = getLocalSalesInstant()
  writeLocal(
    KEYS.SALES,
    sales.map((s) =>
      s.id === saleId
        ? { ...s, isPaid: true, paymentMethod: 'လက်ငင်း (ရှင်းပြီး)' }
        : s
    )
  )
  if (isSupabaseConfigured) {
    try {
      await withTimeout(
        supabase
          .from('pos_sales')
          .update({ is_paid: true, payment_method: 'လက်ငင်း (ရှင်းပြီး)' })
          .eq('id', saleId)
      )
    } catch (e) {
      console.error('markSalePaid cloud error:', e)
    }
  }
}

export function subscribePosAll(onChange) {
  let timer = null
  const debounced = () => {
    clearTimeout(timer)
    timer = setTimeout(() => onChange(), 250)
  }
  window.addEventListener('storage', debounced)
  window.addEventListener('online', debounced)

  let channel = null
  if (isSupabaseConfigured) {
    channel = supabase
      .channel('dorm-pos-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_shop' }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_items' }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_sales' }, debounced)
      .subscribe()
  }

  return () => {
    clearTimeout(timer)
    window.removeEventListener('storage', debounced)
    window.removeEventListener('online', debounced)
    if (channel) supabase.removeChannel(channel)
  }
}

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
    await withTimeout(
      supabase
        .from('pos_shop')
        .update({ name: shop.name, updated_at: new Date().toISOString() })
        .eq('id', 1)
    )

    if (items.length > 0) {
      await withTimeout(
        supabase.from('pos_items').upsert(
          items.map((it) => ({
            id: String(it.id),
            name: String(it.name || ''),
            category: it.category || 'မုန့်မျိုးစုံ',
            cost_price: toSafeInt(it.costPrice),
            sell_price: toSafeInt(it.sellPrice),
            stock: toSafeInt(it.stock),
            emoji: it.emoji || '🍪',
          }))
        )
      )
    }
    if (sales.length > 0) {
      await withTimeout(
        supabase.from('pos_sales').upsert(
          sales.map((s) => ({
            id: String(s.id),
            created_at: s.createdAt || new Date().toISOString(),
            payment_method: s.paymentMethod || 'လက်ငင်း',
            is_paid: Boolean(s.isPaid ?? true),
            note: s.note || '',
            items: s.items || [],
            total_revenue: toSafeInt(s.totalRevenue),
            total_cost: toSafeInt(s.totalCost),
            total_profit: toSafeInt(s.totalProfit),
          }))
        )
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
