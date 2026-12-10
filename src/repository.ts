import {
  checkedRecord, DomainError, assertVersion, reminderCandidates, transition, validateDraft, validateSettings,
  type ActivityAction, type ActivityItem, type Notification, type RecordAction,
} from './domain'
import { defaults, demoRecords, shiftDays, todayInMalaysia, type RecordDraft, type RecordEntry, type Settings } from './inventory'

type StoredData = { records: RecordEntry[]; settings: Settings; notifications: Notification[]; activity: ActivityItem[] }
export type Snapshot = StoredData & { today: string }
const storageKey = 'expirytrack:portfolio:v1'

export function requestToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

function readLocal(): StoredData {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) return JSON.parse(stored)
    const today = todayInMalaysia()
    const activity: ActivityItem[] = [
      { id: 'sample-added', action: 'Added', name: 'Aloe Cooling Gel', date: today },
      { id: 'sample-edited', action: 'Updated', name: 'Peppermint Lozenges', date: shiftDays(today, -1) },
      { id: 'sample-disposed', action: 'Disposed', name: 'Vitamin C Sachets', date: shiftDays(today, -5) },
    ]
    return { records: demoRecords(today), settings: defaults, notifications: [], activity }
  } catch {
    throw new DomainError('STORAGE_ERROR', 'Local demo data could not be read. Check this browser’s site storage.')
  }
}

function writeLocal(data: StoredData) {
  try { localStorage.setItem(storageKey, JSON.stringify(data)) }
  catch { throw new DomainError('STORAGE_ERROR', 'The local demo could not save data. Check this browser’s site storage.') }
}

function addActivity(data: StoredData, action: ActivityAction, name: string) {
  data.activity = [{ id: requestToken(), action, name, date: todayInMalaysia() }, ...data.activity].slice(0, 20)
}

function findRecord(data: StoredData, id: string, version: string) {
  const record = data.records.find(item => item.id === id)
  if (!record) throw new DomainError('NOT_FOUND', 'This record could not be found.')
  assertVersion(record, version)
  return record
}

class LocalInventoryRepository {
  async load(): Promise<Snapshot> {
    const data = readLocal()
    const today = todayInMalaysia()
    const records = data.records.map(record => checkedRecord(record, today, data.settings, record))
    const known = new Set(data.notifications.map(item => item.id))
    const fresh = reminderCandidates(records, today, data.settings).filter(item => !known.has(item.key))
      .map(item => ({ id: item.key, recordId: item.record.id, kind: item.kind, title: item.title, message: item.message, read: false }))
    const updated = { ...data, records, notifications: [...fresh, ...data.notifications] }
    if (JSON.stringify(updated) !== JSON.stringify(data) || !localStorage.getItem(storageKey)) writeLocal(updated)
    return { ...updated, today }
  }

  async save(payload: RecordDraft, requestId: string, id?: string, version = '') {
    const draft = validateDraft(payload)
    const data = readLocal()
    const previous = id ? findRecord(data, id, version) : undefined
    if (previous?.deletedOn) throw new DomainError('VALIDATION_ERROR', 'Restore the record before editing it.')
    if (!previous && data.records.some(record => record.id === requestId)) return this.load()
    const timestamp = new Date().toISOString()
    const record = checkedRecord({
      ...previous, ...draft, id: previous?.id ?? requestId, createdAt: previous?.createdAt ?? timestamp, updatedAt: timestamp,
    }, todayInMalaysia(), data.settings, previous)
    data.records = previous ? data.records.map(item => item.id === record.id ? record : item) : [...data.records, record]
    addActivity(data, previous ? 'Updated' : 'Added', record.name)
    writeLocal(data)
    return this.load()
  }

  async change(id: string, version: string, action: RecordAction) {
    const data = readLocal()
    const previous = findRecord(data, id, version)
    const record = transition(previous, action, todayInMalaysia(), data.settings, new Date().toISOString())
    data.records = data.records.map(item => item.id === id ? record : item)
    addActivity(data, action, record.name)
    writeLocal(data)
  }

  async saveSettings(settings: Settings) {
    const data = readLocal()
    assertVersion(data.settings, settings.updatedAt)
    data.settings = { ...validateSettings(settings, data.settings, true), updatedAt: new Date().toISOString() }
    addActivity(data, 'Settings updated', 'Reminder settings saved')
    writeLocal(data)
  }

  async markRead(ids: string[]) {
    const data = readLocal()
    const selected = new Set(ids)
    data.notifications = data.notifications.map(item => selected.has(item.id) ? { ...item, read: true } : item)
    writeLocal(data)
  }

  async reset() {
    try { localStorage.removeItem(storageKey) }
    catch { throw new DomainError('STORAGE_ERROR', 'The demo could not reset this browser’s storage.') }
  }
}

export const repository = new LocalInventoryRepository()
