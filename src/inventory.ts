export const timeZone = 'Asia/Kuala_Lumpur'
const dayMs = 86_400_000
export const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export type Unit = 'days' | 'weeks' | 'months'
export type Expiry =
  | { type: 'exact'; date: string }
  | { type: 'month'; month: string }
  | { type: 'estimated'; amount: number; unit: Unit }

export type RecordEntry = {
  id: string
  sku: string
  name: string
  expiry: Expiry
  checked: string
  stock: number
  sold: number
  cost: number | null
  notes: string
  disposedOn?: string
  identifiedOn?: string
  deletedOn?: string
  createdAt?: string
  updatedAt?: string
  status?: Status
}

export type RecordDraft = Pick<RecordEntry, 'sku' | 'name' | 'expiry' | 'checked' | 'stock' | 'sold' | 'cost' | 'notes'>
export type Settings = {
  near: number
  early: number
  notifyNear: boolean
  notifyEarly: boolean
  emailEnabled: boolean
  recipient: string
  reminderHour: number
  updatedAt?: string
}

export const defaults: Settings = { near: 3, early: 6, notifyNear: true, notifyEarly: true, emailEnabled: false, recipient: '', reminderHour: 8 }
export const statusLabels = {
  normal: 'Normal',
  early: 'Approaching expiry',
  near: 'Expiring soon',
  expired: 'Expired',
  sold: 'Sold out',
  disposed: 'Disposed',
  deleted: 'Deleted',
}
export type Status = keyof typeof statusLabels
export const typeLabels = { exact: 'Exact date', month: 'Month only', estimated: 'Estimated' }
export type Period = '30' | '60' | 'near' | 'early' | 'custom'

export function todayInMalaysia() {
  const dateParts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const parts = dateParts.formatToParts(new Date())
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

function utc(date: string) {
  return new Date(date + 'T00:00:00Z')
}

export function validDate(date: unknown): date is string {
  if (typeof date !== 'string') return false
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)) return false
  const value = utc(date)
  return Number.isFinite(+value) && value.toISOString().slice(0, 10) === date
}

export function shiftDays(date: string, amount: number) {
  return new Date(+utc(date) + amount * dayMs).toISOString().slice(0, 10)
}

export function shiftMonths(date: string, amount: number) {
  const [year, month, day] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month + amount, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + amount, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

export function estimatedDate(reference: string, amount: number, unit: Unit) {
  return unit === 'months' ? shiftMonths(reference, amount) : shiftDays(reference, amount * (unit === 'weeks' ? 7 : 1))
}

export function expiryKey(record: RecordEntry) {
  const expiry = record.expiry
  if (expiry.type === 'exact') return expiry.date
  if (expiry.type === 'month') return expiry.month
  return estimatedDate(record.checked, expiry.amount, expiry.unit)
}

export function dueBy(record: RecordEntry, cutoff: string) {
  return expiryAnchor(record) <= cutoff
}

export function expiryAnchor(record: RecordEntry) {
  const key = expiryKey(record)
  return record.expiry.type === 'month' ? key + '-01' : key
}

export function thresholdDate(record: RecordEntry, months: number) {
  const anchor = expiryAnchor(record)
  if (+anchor.slice(0, 4) === 1000 && +anchor.slice(5, 7) <= months) return '1000-01-01'
  return shiftMonths(anchor, -months)
}

export function statusOf(record: RecordEntry, today: string, settings: Settings): Status {
  if (record.deletedOn) return 'deleted'
  if (record.disposedOn) return 'disposed'
  if (record.stock === 0) return 'sold'
  if (expiryKey(record) < (record.expiry.type === 'month' ? today.slice(0, 7) : today)) return 'expired'
  if (today >= thresholdDate(record, settings.near)) return 'near'
  if (today >= thresholdDate(record, settings.early)) return 'early'
  return 'normal'
}

export function remaining(record: RecordEntry, today: string) {
  const key = expiryKey(record)
  const monthOnly = record.expiry.type === 'month'
  const [year, month] = key.split('-').map(Number)
  const [currentYear, currentMonth] = today.split('-').map(Number)
  const count = monthOnly ? (year - currentYear) * 12 + month - currentMonth : Math.round((+utc(key) - +utc(today)) / dayMs)
  if (count === 0) return monthOnly ? 'This month' : 'Today'
  const unit = monthOnly ? 'mo' : Math.abs(count) === 1 ? 'day' : 'days'
  return `${Math.abs(count)} ${unit}${count < 0 ? ' ago' : ' left'}`
}

export function periodEnd(period: Period, today: string, settings: Settings, customDays: number) {
  if (period === 'near' || period === 'early') return shiftMonths(today, settings[period])
  return shiftDays(today, period === 'custom' ? customDays : Number(period))
}

export function formatDate(value: string) {
  return value.split('-').reverse().join('/')
}

export function formatExpiry(record: RecordEntry) {
  const key = expiryKey(record)
  return record.expiry.type === 'month' ? `${monthNames[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : formatDate(key)
}

export function money(value: number | null | undefined) {
  return value == null ? '—' : `RM ${value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function subtotal(record: RecordEntry) {
  return record.cost == null ? null : Math.round(record.cost * 100) * record.stock / 100
}

export function nearest(a: RecordEntry, b: RecordEntry) {
  return expiryKey(a).localeCompare(expiryKey(b)) || a.name.localeCompare(b.name)
}

export function demoRecords(today: string): RecordEntry[] {
  const exact = (days: number): Expiry => ({ type: 'exact', date: shiftDays(today, days) })
  const month = (months: number): Expiry => ({ type: 'month', month: shiftMonths(today, months).slice(0, 7) })
  const batches: [string, string, number, number, number, Expiry, string?, boolean?][] = [
    ['DEMO-101', 'Citrus Hand Wash 250 ml', 5, 2, 9.90, exact(15)],
    ['DEMO-102', 'Aloe Cooling Gel', 3, 1, 12.50, exact(7)],
    ['DEMO-103', 'Oat & Honey Snack Bites', 12, 0, 8.20, exact(45)],
    ['DEMO-104', 'Berry Wellness Syrup 60 ml', 4, 0, 15.90, { type: 'estimated', amount: 8, unit: 'weeks' }],
    ['DEMO-105', 'Peppermint Lozenges', 8, 3, 4.50, month(2)],
    ['DEMO-101', 'Citrus Hand Wash 250 ml', 10, 0, 9.90, exact(115)],
    ['DEMO-106', 'Roasted Chia Crunch', 5, 1, 14.30, month(4)],
    ['DEMO-107', 'Coconut Hair Serum', 4, 0, 18.00, exact(245)],
    ['DEMO-108', 'Lemon Drink Mix', 9, 5, 6.25, { type: 'estimated', amount: 8, unit: 'months' }],
    ['DEMO-109', 'Ginger Chews', 17, 6, 3.70, exact(-4), 'Check shelf and back stock.'],
    ['DEMO-110', 'Mango Oat Biscuits', 13, 0, 4.20, month(-1)],
    ['DEMO-111', 'Vanilla Wafer Rolls', 0, 12, 4.10, exact(-8)],
    ['DEMO-112', 'Orange Hydration Tablets', 0, 9, 7.90, month(1)],
    ['DEMO-113', 'Vitamin C Sachets', 6, 17, 5.60, exact(-38), 'Removed from sale.', true],
  ]
  return batches.map(([sku, name, stock, sold, cost, expiry, notes, disposed], index) => ({
    id: `sample-${index + 1}`, sku, name, expiry, stock, sold, cost, notes: notes ?? '',
    checked: shiftDays(today, expiry.type === 'estimated' ? 0 : -index % 4),
    disposedOn: disposed ? shiftDays(today, -5) : undefined,
  })).map(record => ({
    ...record,
    identifiedOn: statusOf(record, today, defaults) === 'expired' || record.disposedOn ? record.checked : undefined,
  }))
}
