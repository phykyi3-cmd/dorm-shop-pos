import { supabase, isSupabaseConfigured } from './supabase'

// IMPORTANT: NEVER change these v1 keys so existing device data is preserved across all updates!
const KEYS = {
  ITEMS: 'dorm_pos_items_v1',
  SALES: 'dorm_pos_sales_v1',
  SHOP: 'dorm_pos_shop_v1',
  STOCK_LOGS: 'dorm_pos_stock_logs_v1',
  EXPENSES: 'dorm_pos_expenses_v1',
  LEGACY_ITEMS_V2: 'dorm_pos_items_v2',
  LEGACY_SALES_V2: 'dorm_pos_sales_v2',
  LEGACY_SHOP_V2: 'dorm_pos_shop_v2',
  KNOWN_ITEM_IDS: 'dorm_pos_known_item_ids_v1',
  KNOWN_SALE_IDS: 'dorm_pos_known_sale_ids_v1',
  KNOWN_LOG_IDS: 'dorm_pos_known_log_ids_v1',
  KNOWN_EXPENSE_IDS: 'dorm_pos_known_expense_ids_v1',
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

export function getLocalStockLogsInstant() {
  return readLocal(KEYS.STOCK_LOGS, [])
}

export function getLocalExpensesInstant() {
  return readLocal(KEYS.EXPENSES, [])
}

function withTimeout(promise, ms = 4000) {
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

function mapStockLogFromDb(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    itemId: row.item_id,
    itemName: row.item_name,
    emoji: row.emoji || '🍪',
    changeQty: Number(row.change_qty || 0),
    prevStock: Number(row.prev_stock || 0),
    newStock: Number(row.new_stock || 0),
    actionType: row.action_type || 'restock',
    note: row.note || '',
  }
}

function mapExpenseFromDb(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    expenseDate: row.expense_date || toLocalDateKey(row.created_at),
    title: row.title || '',
    amount: Number(row.amount || 0),
    note: row.note || '',
  }
}

function appendStockLogInstant(entry) {
  if (!entry || !entry.changeQty) return getLocalStockLogsInstant()
  const nowIso = entry.createdAt || new Date().toISOString()
  const id =
    entry.id ||
    `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const logObj = {
    id,
    createdAt: nowIso,
    itemId: String(entry.itemId),
    itemName: String(entry.itemName || ''),
    emoji: entry.emoji || '🍪',
    changeQty: Math.round(Number(entry.changeQty)),
    prevStock: toSafeInt(entry.prevStock),
    newStock: toSafeInt(entry.newStock),
    actionType: entry.actionType || 'restock',
    note: String(entry.note || ''),
  }

  const currentLogs = getLocalStockLogsInstant()
  const nextLogs = [logObj, ...currentLogs].slice(0, 500)
  writeLocal(KEYS.STOCK_LOGS, nextLogs)

  if (isSupabaseConfigured) {
    const dbRow = {
      id: logObj.id,
      created_at: logObj.createdAt,
      item_id: logObj.itemId,
      item_name: logObj.itemName,
      emoji: logObj.emoji,
      change_qty: logObj.changeQty,
      prev_stock: logObj.prevStock,
      new_stock: logObj.newStock,
      action_type: logObj.actionType,
      note: logObj.note,
    }
    void withTimeout(supabase.from('pos_stock_logs').upsert(dbRow), 5000)
      .then(({ error }) => {
        if (!error) {
          const known = new Set(readLocal(KEYS.KNOWN_LOG_IDS, []))
          known.add(id)
          writeLocal(KEYS.KNOWN_LOG_IDS, [...known])
        }
      })
      .catch(() => {})
  }

  return nextLogs
}

let inFlightMigration = null
export function ensureLocalMigratedToCloud() {
  if (!isSupabaseConfigured) return Promise.resolve()
  if (inFlightMigration) return inFlightMigration

  inFlightMigration = (async () => {
    const localItems = getLocalItemsInstant()
    const localSales = getLocalSalesInstant()
    const localLogs = getLocalStockLogsInstant()
    const localShop = getLocalShopInstant()
    const knownItemIds = new Set(readLocal(KEYS.KNOWN_ITEM_IDS, []))
    const knownSaleIds = new Set(readLocal(KEYS.KNOWN_SALE_IDS, []))
    const knownLogIds = new Set(readLocal(KEYS.KNOWN_LOG_IDS, []))

    if (
      localItems.length === 0 &&
      localSales.length === 0 &&
      localLogs.length === 0
    ) {
      return
    }

    try {
      const [{ data: cloudItemRows }, { data: cloudSaleRows }] = await withTimeout(
        Promise.all([
          supabase.from('pos_items').select('id'),
          supabase.from('pos_sales').select('id'),
        ]),
        5000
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
              .eq('id', 1),
            4000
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
          5000
        )
        if (!error) {
          rows.forEach((r) => knownItemIds.add(r.id))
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
          5000
        )
        if (!error) {
          sRows.forEach((r) => knownSaleIds.add(r.id))
          writeLocal(KEYS.KNOWN_SALE_IDS, [...knownSaleIds])
        }
      }

      // Sync any unsynced local stock logs if table exists
      const logsToUpload = localLogs.filter((l) => !knownLogIds.has(String(l.id)))
      if (logsToUpload.length > 0) {
        const lRows = logsToUpload.map((l) => ({
          id: String(l.id),
          created_at: l.createdAt || new Date().toISOString(),
          item_id: String(l.itemId || ''),
          item_name: String(l.itemName || ''),
          emoji: l.emoji || '🍪',
          change_qty: Math.round(Number(l.changeQty || 0)),
          prev_stock: toSafeInt(l.prevStock),
          new_stock: toSafeInt(l.newStock),
          action_type: l.actionType || 'restock',
          note: l.note || '',
        }))
        const { error } = await withTimeout(
          supabase.from('pos_stock_logs').upsert(lRows),
          5000
        )
        if (!error) {
          lRows.forEach((r) => knownLogIds.add(r.id))
          writeLocal(KEYS.KNOWN_LOG_IDS, [...knownLogIds])
        }
      }
    } catch {
      // Cloud unreachable on this network; local data stays intact and will retry later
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
        supabase.from('pos_shop').select('*').eq('id', 1).single(),
        4000
      )
      if (!error && data) {
        writeLocal(KEYS.SHOP, { name: data.name })
        return { name: data.name }
      }
    } catch {
      // ignore
    }
  }
  return getLocalShopInstant()
}

export function updateShopNameInstant(name) {
  const clean = name.trim() || DEFAULT_SHOP.name
  const next = { name: clean }
  writeLocal(KEYS.SHOP, next)
  if (isSupabaseConfigured) {
    void withTimeout(
      supabase
        .from('pos_shop')
        .update({ name: clean, updated_at: new Date().toISOString() })
        .eq('id', 1),
      4000
    ).catch(() => {})
  }
  return next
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
          .order('created_at', { ascending: false }),
        4000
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
    } catch {
      // ignore
    }
  }
  return localItems
}

// --- STOCK LOGS ---
export async function fetchStockLogs() {
  const localLogs = getLocalStockLogsInstant()
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('pos_stock_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300),
        4000
      )
      if (!error && data) {
        const mapped = data.map(mapStockLogFromDb)
        const cloudIds = new Set(mapped.map((x) => x.id))
        const knownIds = new Set(readLocal(KEYS.KNOWN_LOG_IDS, []))
        const unsyncedLocal = localLogs.filter(
          (l) => !cloudIds.has(l.id) && !knownIds.has(l.id)
        )
        const merged = mergeById(unsyncedLocal, mapped).sort((a, b) =>
          String(b.createdAt).localeCompare(String(a.createdAt))
        )
        if (mapped.length > 0) {
          writeLocal(
            KEYS.KNOWN_LOG_IDS,
            [...new Set([...knownIds, ...mapped.map((x) => x.id)])]
          )
          writeLocal(KEYS.STOCK_LOGS, merged)
        }
        return merged.length > 0 ? merged : localLogs
      }
    } catch {
      // ignore if table not created yet or offline
    }
  }
  return localLogs
}

// Synchronous instant local save + automatic stock movement log + background cloud sync!
export function upsertItemInstant(item) {
  const id = item.id || `it_${Date.now()}`
  const newStock = toSafeInt(item.stock)
  const dbRow = {
    id,
    name: String(item.name || '').trim(),
    category: item.category || 'မုန့်မျိုးစုံ',
    cost_price: toSafeInt(item.costPrice),
    sell_price: toSafeInt(item.sellPrice),
    stock: newStock,
    emoji: item.emoji || '🍪',
  }

  const list = getLocalItemsInstant()
  const existing = list.find((x) => x.id === id)
  const prevStock = existing ? toSafeInt(existing.stock) : 0
  const delta = newStock - prevStock

  const mapped = mapItemFromDb({ ...dbRow, created_at: existing?.createdAt || new Date().toISOString() })
  const nextList = existing
    ? list.map((x) => (x.id === id ? mapped : x))
    : [mapped, ...list]
  writeLocal(KEYS.ITEMS, nextList)

  let nextLogs = getLocalStockLogsInstant()
  if (!existing && newStock > 0) {
    nextLogs = appendStockLogInstant({
      itemId: id,
      itemName: dbRow.name,
      emoji: dbRow.emoji,
      changeQty: newStock,
      prevStock: 0,
      newStock,
      actionType: 'add',
      note: 'ပစ္စည်းအသစ်ထည့်',
    })
  } else if (existing && delta !== 0) {
    nextLogs = appendStockLogInstant({
      itemId: id,
      itemName: dbRow.name,
      emoji: dbRow.emoji,
      changeQty: delta,
      prevStock,
      newStock,
      actionType: delta > 0 ? 'restock' : 'adjust',
      note: delta > 0 ? 'Stock ထပ်ဖြည့် (Edit)' : 'လက်ကျန်ပြင်ဆင် (Edit)',
    })
  }

  if (isSupabaseConfigured) {
    void withTimeout(supabase.from('pos_items').upsert(dbRow), 5000)
      .then(({ error }) => {
        if (!error) {
          const known = new Set(readLocal(KEYS.KNOWN_ITEM_IDS, []))
          known.add(id)
          writeLocal(KEYS.KNOWN_ITEM_IDS, [...known])
        }
      })
      .catch(() => {})
  }

  return { nextList, nextLogs }
}

export function adjustItemStockInstant(id, newStock, note = 'Stock ထပ်ဖြည့်') {
  const safeStock = toSafeInt(newStock)
  const list = getLocalItemsInstant()
  const existing = list.find((x) => x.id === id)
  const prevStock = existing ? toSafeInt(existing.stock) : 0
  const delta = safeStock - prevStock

  const nextList = list.map((x) => (x.id === id ? { ...x, stock: safeStock } : x))
  writeLocal(KEYS.ITEMS, nextList)

  let nextLogs = getLocalStockLogsInstant()
  if (existing && delta !== 0) {
    nextLogs = appendStockLogInstant({
      itemId: id,
      itemName: existing.name,
      emoji: existing.emoji,
      changeQty: delta,
      prevStock,
      newStock: safeStock,
      actionType: delta > 0 ? 'restock' : 'adjust',
      note,
    })
  }

  if (isSupabaseConfigured) {
    void withTimeout(
      supabase.from('pos_items').update({ stock: safeStock }).eq('id', id),
      4000
    ).catch(() => {})
  }
  return { nextList, nextLogs }
}

export function removeItemInstant(id) {
  const list = getLocalItemsInstant()
  const nextList = list.filter((x) => x.id !== id)
  writeLocal(KEYS.ITEMS, nextList)
  if (isSupabaseConfigured) {
    void withTimeout(supabase.from('pos_items').delete().eq('id', id), 4000).catch(
      () => {}
    )
  }
  return nextList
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
          .order('created_at', { ascending: false }),
        4000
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
    } catch {
      // ignore
    }
  }
  return localSales
}

// Synchronous instant sale + stock deduction + stock outflow logs + background cloud sync!
export function recordSaleInstant(sale, currentItems) {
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
  const nextSales = [mapSaleFromDb(dbRow), ...sales]
  writeLocal(KEYS.SALES, nextSales)

  const nextItems = currentItems.map((it) => {
    const sold = (sale.items || []).find((x) => x.id === it.id)
    if (!sold) return it
    return { ...it, stock: Math.max(0, toSafeInt(it.stock) - toSafeInt(sold.qty)) }
  })
  writeLocal(KEYS.ITEMS, nextItems)

  let nextLogs = getLocalStockLogsInstant()
  for (const sold of sale.items || []) {
    const existing = currentItems.find((x) => x.id === sold.id)
    const prevStock = existing ? toSafeInt(existing.stock) : 0
    const qty = toSafeInt(sold.qty)
    const newStock = Math.max(0, prevStock - qty)
    nextLogs = appendStockLogInstant({
      id: `log_sale_${id}_${sold.id}`,
      createdAt: dbRow.created_at,
      itemId: sold.id,
      itemName: sold.name,
      emoji: existing?.emoji || '🍪',
      changeQty: -qty,
      prevStock,
      newStock,
      actionType: 'sale',
      note: `အရောင်း (${sale.paymentMethod})${sale.note ? ` · ${sale.note}` : ''}`,
    })
  }

  if (isSupabaseConfigured) {
    void (async () => {
      try {
        const { error } = await withTimeout(
          supabase.from('pos_sales').insert(dbRow),
          5000
        )
        if (!error) {
          const known = new Set(readLocal(KEYS.KNOWN_SALE_IDS, []))
          known.add(id)
          writeLocal(KEYS.KNOWN_SALE_IDS, [...known])
        }
        await Promise.all(
          (sale.items || []).map((sold) => {
            const existing = currentItems.find((x) => x.id === sold.id)
            if (!existing) return Promise.resolve()
            const nextStock = Math.max(
              0,
              toSafeInt(existing.stock) - toSafeInt(sold.qty)
            )
            return withTimeout(
              supabase
                .from('pos_items')
                .update({ stock: nextStock })
                .eq('id', sold.id),
              4000
            )
          })
        )
      } catch {
        // Offline / slow network; local data stays intact and auto-syncs later
      }
    })()
  }

  return { nextSales, nextItems, nextLogs }
}

export function deleteSaleAndRestoreStockInstant(sale, currentItems) {
  const sales = getLocalSalesInstant()
  const nextSales = sales.filter((s) => s.id !== sale.id)
  writeLocal(KEYS.SALES, nextSales)

  const nextItems = currentItems.map((it) => {
    const sold = (sale.items || []).find((x) => x.id === it.id)
    if (!sold) return it
    return { ...it, stock: toSafeInt(it.stock) + toSafeInt(sold.qty) }
  })
  writeLocal(KEYS.ITEMS, nextItems)

  let nextLogs = getLocalStockLogsInstant()
  for (const sold of sale.items || []) {
    const existing = currentItems.find((x) => x.id === sold.id)
    const prevStock = existing ? toSafeInt(existing.stock) : 0
    const qty = toSafeInt(sold.qty)
    nextLogs = appendStockLogInstant({
      itemId: sold.id,
      itemName: sold.name,
      emoji: existing?.emoji || '🍪',
      changeQty: qty,
      prevStock,
      newStock: prevStock + qty,
      actionType: 'restore',
      note: 'အရောင်းဖျက် ပြန်ပေါင်း',
    })
  }

  if (isSupabaseConfigured) {
    void (async () => {
      try {
        await withTimeout(supabase.from('pos_sales').delete().eq('id', sale.id), 4000)
        await Promise.all(
          (sale.items || []).map((sold) => {
            const existing = currentItems.find((x) => x.id === sold.id)
            if (!existing) return Promise.resolve()
            const nextStock = toSafeInt(existing.stock) + toSafeInt(sold.qty)
            return withTimeout(
              supabase
                .from('pos_items')
                .update({ stock: nextStock })
                .eq('id', sold.id),
              4000
            )
          })
        )
      } catch {
        // ignore
      }
    })()
  }

  return { nextSales, nextItems, nextLogs }
}

export function markSalePaidInstant(saleId) {
  const sales = getLocalSalesInstant()
  const nextSales = sales.map((s) =>
    s.id === saleId
      ? { ...s, isPaid: true, paymentMethod: 'လက်ငင်း (ရှင်းပြီး)' }
      : s
  )
  writeLocal(KEYS.SALES, nextSales)
  if (isSupabaseConfigured) {
    void withTimeout(
      supabase
        .from('pos_sales')
        .update({ is_paid: true, payment_method: 'လက်ငင်း (ရှင်းပြီး)' })
        .eq('id', saleId),
      4000
    ).catch(() => {})
  }
  return nextSales
}

// --- EXPENSES (ထွေထွေသုံးစရိတ်) ---
export async function fetchExpenses() {
  const localExpenses = getLocalExpensesInstant()
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('pos_expenses')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300),
        4000
      )
      if (!error && data) {
        const mapped = data.map(mapExpenseFromDb)
        const cloudIds = new Set(mapped.map((x) => x.id))
        const knownIds = new Set(readLocal(KEYS.KNOWN_EXPENSE_IDS, []))
        const unsyncedLocal = localExpenses.filter(
          (e) => !cloudIds.has(e.id) && !knownIds.has(e.id)
        )
        const merged = mergeById(unsyncedLocal, mapped).sort((a, b) =>
          String(b.createdAt).localeCompare(String(a.createdAt))
        )
        if (mapped.length > 0) {
          writeLocal(
            KEYS.KNOWN_EXPENSE_IDS,
            [...new Set([...knownIds, ...mapped.map((x) => x.id)])]
          )
          writeLocal(KEYS.EXPENSES, merged)
        }
        return merged.length > 0 ? merged : localExpenses
      }
    } catch {
      // ignore if table not created yet or offline
    }
  }
  return localExpenses
}

export function addExpenseInstant(expense) {
  const id = expense.id || `exp_${Date.now()}`
  const createdAt = expense.createdAt || new Date().toISOString()
  const expObj = {
    id,
    createdAt,
    expenseDate: expense.expenseDate || toLocalDateKey(createdAt),
    title: String(expense.title || '').trim(),
    amount: toSafeInt(expense.amount),
    note: String(expense.note || '').trim(),
  }

  const current = getLocalExpensesInstant()
  const nextExpenses = [expObj, ...current]
  writeLocal(KEYS.EXPENSES, nextExpenses)

  if (isSupabaseConfigured) {
    const dbRow = {
      id: expObj.id,
      created_at: expObj.createdAt,
      expense_date: expObj.expenseDate,
      title: expObj.title,
      amount: expObj.amount,
      note: expObj.note,
    }
    void withTimeout(supabase.from('pos_expenses').upsert(dbRow), 5000)
      .then(({ error }) => {
        if (!error) {
          const known = new Set(readLocal(KEYS.KNOWN_EXPENSE_IDS, []))
          known.add(id)
          writeLocal(KEYS.KNOWN_EXPENSE_IDS, [...known])
        }
      })
      .catch(() => {})
  }

  return nextExpenses
}

export function removeExpenseInstant(id) {
  const current = getLocalExpensesInstant()
  const nextExpenses = current.filter((e) => e.id !== id)
  writeLocal(KEYS.EXPENSES, nextExpenses)
  if (isSupabaseConfigured) {
    void withTimeout(supabase.from('pos_expenses').delete().eq('id', id), 4000).catch(
      () => {}
    )
  }
  return nextExpenses
}

export function subscribePosAll(onChange) {
  let timer = null
  const debounced = () => {
    clearTimeout(timer)
    timer = setTimeout(() => onChange(), 300)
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_stock_logs' }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pos_expenses' }, debounced)
      .subscribe()
  }

  return () => {
    clearTimeout(timer)
    window.removeEventListener('storage', debounced)
    window.removeEventListener('online', debounced)
    if (channel) supabase.removeChannel(channel)
  }
}

export function exportFullBackupJSON(shop, items, sales, stockLogs = [], expenses = []) {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    shop,
    items,
    sales,
    stockLogs,
    expenses,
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
  const stockLogs = backupData.stockLogs || []

  writeLocal(KEYS.SHOP, shop)
  writeLocal(KEYS.ITEMS, items)
  writeLocal(KEYS.SALES, sales)
  if (stockLogs.length > 0) writeLocal(KEYS.STOCK_LOGS, stockLogs)

  if (isSupabaseConfigured) {
    void withTimeout(
      supabase
        .from('pos_shop')
        .update({ name: shop.name, updated_at: new Date().toISOString() })
        .eq('id', 1),
      4000
    ).catch(() => {})

    if (items.length > 0) {
      void withTimeout(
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
        ),
        5000
      ).catch(() => {})
    }
    if (sales.length > 0) {
      void withTimeout(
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
        ),
        5000
      ).catch(() => {})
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
