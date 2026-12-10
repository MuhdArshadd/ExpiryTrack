import {
  estimatedDate, expiryKey, formatExpiry, remaining, statusOf, subtotal, thresholdDate, typeLabels, validDate,
  type RecordDraft, type RecordEntry, type Settings,
} from './inventory'

export { defaults, expiryKey, formatExpiry, remaining, statusOf, subtotal, timeZone, typeLabels, validDate } from './inventory'

export type RecordAction = 'Deleted' | 'Disposed' | 'Sold out' | 'Restored'
export type ActivityAction = 'Added' | 'Updated' | RecordAction | 'Reminder sent' | 'Settings updated' | 'Backup created'
export type ActivityItem = { id: string; action: ActivityAction; name: string; date: string }
export type Notification = { id: string; recordId: string; kind: '6_MONTH' | '3_MONTH' | 'EXPIRED' | 'WARNING'; title: string; message: string; read: boolean }

export class DomainError extends Error {
  constructor(public code: string, message: string) { super(message) }
}

function invalid(message: string): never {
  throw new DomainError('VALIDATION_ERROR', message)
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Invalid request.')
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, limit: number, required = true) {
  if (typeof value !== 'string' || value.trim().length > limit || (required && !value.trim())) invalid(`Enter a valid ${label}.`)
  return value.trim()
}

function quantity(value: unknown, label: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 999_999_999) {
    invalid(`Enter a non-negative whole number for ${label} (up to 999,999,999).`)
  }
  return value
}

export function validateDraft(input: unknown): RecordDraft {
  const value = object(input)
  const sku = text(value.sku, 'SKU', 40)
  const name = text(value.name, 'product name', 120)
  const notes = text(value.notes ?? '', 'notes field', 500, false)
  const stock = quantity(value.stock, 'stock')
  const sold = quantity(value.sold ?? 0, 'quantity sold')
  const cost = value.cost ?? null
  if (cost !== null && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 ||
      Math.abs(Math.round(cost * 100) / 100 - cost) > 1e-9 || !Number.isSafeInteger(Math.round(cost * 100) * Math.max(1, stock)))) {
    invalid('Enter a non-negative RM unit cost with at most two decimal places and a valid subtotal.')
  }
  const checked = value.checked ?? ''
  if (checked !== '' && !validDate(checked)) invalid('Enter a valid date checked.')
  const details = object(value.expiry)
  let expiry: RecordDraft['expiry']
  if (details.type === 'exact' && validDate(details.date)) expiry = { type: 'exact', date: details.date }
  else if (details.type === 'month' && typeof details.month === 'string' && validDate(details.month + '-01')) {
    expiry = { type: 'month', month: details.month }
  } else if (details.type === 'estimated' && validDate(checked)) {
    const { amount, unit } = details
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 100000 ||
      (unit !== 'days' && unit !== 'weeks' && unit !== 'months') || !validDate(estimatedDate(checked, amount, unit))) {
      invalid('Enter a positive duration that yields a valid estimated expiry date.')
    }
    expiry = { type: 'estimated', amount, unit }
  } else invalid('Enter valid expiry information and a reference date for estimates.')
  return { sku, name, notes, stock, sold, cost, checked, expiry }
}

export function normalizeEmail(value: unknown) {
  const email = text(value, 'email address', 254).toLowerCase()
  if (!/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ||
    email.includes('..') || email.split('@')[0].length > 64 ||
    !email.split('@')[1].split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    invalid('Enter a valid email address.')
  }
  return email
}

export function validateSettings(input: unknown, current: Settings, allowBlank = false): Settings {
  const value = object(input)
  const { notifyNear, notifyEarly, emailEnabled, reminderHour } = value
  if (typeof notifyNear !== 'boolean' || typeof notifyEarly !== 'boolean' || typeof emailEnabled !== 'boolean') {
    invalid('Choose valid reminder and email settings.')
  }
  if (typeof reminderHour !== 'number' || !Number.isInteger(reminderHour) || reminderHour < 0 || reminderHour > 23) {
    invalid('Choose a valid daily reminder hour.')
  }
  const recipient = allowBlank && value.recipient === '' ? '' : normalizeEmail(value.recipient)
  return { ...current, notifyNear, notifyEarly, emailEnabled, recipient, reminderHour }
}

export function assertVersion(record: { updatedAt?: string }, version: unknown) {
  if ((record.updatedAt ?? '') !== (version ?? '')) {
    throw new DomainError('CONFLICT', 'This item changed in another session. Reopen it to use the latest values.')
  }
}

export function checkedRecord(record: RecordEntry, today: string, settings: Settings, previous?: RecordEntry) {
  const status = statusOf(record, today, settings)
  const sameExpiry = previous && previous.expiry.type === record.expiry.type && expiryKey(previous) === expiryKey(record)
  const identifiedOn = status === 'expired' ? (sameExpiry ? previous.identifiedOn ?? today : today)
    : status === 'disposed' || status === 'deleted' ? record.identifiedOn : undefined
  return { ...record, identifiedOn, status }
}

export function transition(record: RecordEntry, action: RecordAction, today: string, settings: Settings, timestamp: string) {
  const status = statusOf(record, today, settings)
  const next: RecordEntry = { ...record, updatedAt: timestamp }
  if (action === 'Restored' && status === 'deleted') delete next.deletedOn
  else if (action === 'Deleted' && status !== 'deleted') next.deletedOn = today
  else if (action === 'Disposed' && status === 'expired') next.disposedOn = today
  else if (action === 'Sold out' && ['normal', 'early', 'near', 'expired'].includes(status)) next.stock = 0
  else invalid('This action is unavailable for the current record status.')
  return checkedRecord(next, today, settings, record)
}

export function reminderCandidates(records: RecordEntry[], today: string, settings: Settings) {
  return records.flatMap(record => {
    const status = statusOf(record, today, settings)
    if (status === 'disposed' || status === 'sold' || status === 'deleted') return []
    const fingerprint = `${record.expiry.type}:${expiryKey(record)}`
    const milestones: { kind: '6_MONTH' | '3_MONTH' | 'EXPIRED'; threshold: string }[] = []
    if (status === 'expired') milestones.push({ kind: 'EXPIRED', threshold: today })
    else {
      const near = thresholdDate(record, settings.near)
      const early = thresholdDate(record, settings.early)
      if (settings.notifyNear && today >= near) milestones.push({ kind: '3_MONTH', threshold: near })
      if (settings.notifyEarly && today >= early) milestones.push({ kind: '6_MONTH', threshold: early })
    }
    return milestones.map(({ kind, threshold }) => ({
      record, fingerprint, kind, threshold, key: `${record.id}|${fingerprint}|${kind}`,
      title: record.name,
      message: `${kind === 'EXPIRED' ? 'Expired' : kind === '3_MONTH' ? '3-month reminder' : '6-month reminder'} · ${formatExpiry(record)} · ${typeLabels[record.expiry.type]} · ${remaining(record, today)}`,
    }))
  })
}

export function csvRecords(records: RecordEntry[]) {
  const headers = ['Record ID', 'SKU', 'Product', 'Expiry', 'Expiry Type', 'Date Checked', 'In Stock', 'Sold', 'Unit Cost (RM)', 'Subtotal (RM)', 'Status', 'Notes']
  const cell = (value: unknown) => {
    const raw = String(value ?? '')
    const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  const rows = records.map(record => [record.id, record.sku, record.name, expiryKey(record), typeLabels[record.expiry.type],
    record.checked, record.stock, record.sold, record.cost, subtotal(record), record.status, record.notes])
  return [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n')
}
