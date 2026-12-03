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

export const SAMPLE_ITEMS = [
  {
    id: 'it_1',
    name: 'မားမား ခေါက်ဆွဲခြောက်',
    category: 'ခေါက်ဆွဲ/အစားအစာ',
    costPrice: 600,
    sellPrice: 900,
    stock: 20,
    emoji: '🍜',
  },
  {
    id: 'it_2',
    name: 'ကော်ဖီမစ် (၁ ထုပ်)',
    category: 'အအေး/ကော်ဖီ',
    costPrice: 350,
    sellPrice: 500,
    stock: 30,
    emoji: '☕',
  },
  {
    id: 'it_3',
    name: 'အာလူးကြော်ထုပ်',
    category: 'မုန့်မျိုးစုံ',
    costPrice: 1100,
    sellPrice: 1500,
    stock: 12,
    emoji: '🍟',
  },
  {
    id: 'it_4',
    name: 'အချိုရည်ဘူး',
    category: 'အအေး/ကော်ဖီ',
    costPrice: 1200,
    sellPrice: 1600,
    stock: 15,
    emoji: '🥤',
  },
  {
    id: 'it_5',
    name: 'ချောကလက် ဘီစကစ်',
    category: 'မုန့်မျိုးစုံ',
    costPrice: 800,
    sellPrice: 1200,
    stock: 10,
    emoji: '🍪',
  },
  {
    id: 'it_6',
    name: 'တစ်ရှူးထုပ်',
    category: 'အသုံးအဆောင်',
    costPrice: 700,
    sellPrice: 1000,
    stock: 8,
    emoji: '🧻',
  },
]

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

export function loadItems() {
  try {
    const raw = localStorage.getItem(KEYS.ITEMS)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveItems(items) {
  localStorage.setItem(KEYS.ITEMS, JSON.stringify(items))
}

export function loadSales() {
  try {
    const raw = localStorage.getItem(KEYS.SALES)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveSales(sales) {
  localStorage.setItem(KEYS.SALES, JSON.stringify(sales))
}

export function loadShop() {
  try {
    const raw = localStorage.getItem(KEYS.SHOP)
    return raw ? JSON.parse(raw) : DEFAULT_SHOP
  } catch {
    return DEFAULT_SHOP
  }
}

export function saveShop(shop) {
  localStorage.setItem(KEYS.SHOP, JSON.stringify(shop))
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

  // UTF-8 BOM so Excel opens Burmese text cleanly!
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
