import { useState, type FormEvent } from 'react'
import { Clock3, Download, RotateCcw } from 'lucide-react'
import { csvRecords } from './domain'
import { defaults, type RecordEntry, type Settings } from './inventory'
import { Modal } from './RecordForm'

export function ReminderSettings({ settings, onSave, onReset, busy, blocked, error, records }: {
  settings: Settings; onSave: (update: Settings) => void; onReset: () => void
  busy: boolean; blocked: boolean; error: string; records: RecordEntry[]
}) {
  const [draft, setDraft] = useState(settings)
  const [confirmReset, setConfirmReset] = useState(false)
  const disabled = busy || blocked

  function save(event: FormEvent) {
    event.preventDefault()
    onSave(draft)
  }

  function exportCsv() {
    const url = URL.createObjectURL(new Blob(['\uFEFF', csvRecords(records)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'expirytrack-demo-records.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <form className="settings-layout" onSubmit={save}>
    <section className="panel">
      <div className="section-heading">
        <div className="section-title"><div className="section-icon mint"><Clock3 size={18} /></div><div><h2>In-app alerts</h2><p>Choose which expiry milestones show up under the bell.</p></div></div>
      </div>
      <div className="settings-content">
        <label className="settings-row"><span><strong>3-month alerts</strong><small>Priority reminders for the nearest expiry dates.</small></span>
          <input className="switch" type="checkbox" role="switch" checked={draft.notifyNear} disabled={disabled} onChange={event => setDraft({ ...draft, notifyNear: event.target.checked })} />
        </label>
        <label className="settings-row"><span><strong>6-month alerts</strong><small>Early reminders for upcoming expiry dates.</small></span>
          <input className="switch" type="checkbox" role="switch" checked={draft.notifyEarly} disabled={disabled} onChange={event => setDraft({ ...draft, notifyEarly: event.target.checked })} />
        </label>
        <div className="settings-actions"><button className="button primary" disabled={disabled}>Save settings</button></div>
        {error && <p className="field-note form-error" role="alert">{error}</p>}
      </div>
    </section>
    <section className="panel">
      <div className="section-heading">
        <div className="section-title"><div className="section-icon blue"><Download size={18} /></div><div><h2>Demo data</h2><p>Export your records or start over with the original samples.</p></div></div>
      </div>
      <div className="settings-content settings-actions">
        <button type="button" className="button secondary" disabled={blocked} onClick={exportCsv}>Export records CSV</button>
        <button type="button" className="button secondary" disabled={disabled} onClick={() => setConfirmReset(true)}><RotateCcw size={16} />Reset demo</button>
      </div>
    </section>
    {confirmReset && <Modal title="Reset the demo?" compact onClose={() => setConfirmReset(false)}>
      <div className="modal-body"><p>This replaces your changes in this browser with the original sample inventory.</p></div>
      <div className="modal-footer">
        <button type="button" className="button secondary" onClick={() => setConfirmReset(false)}>Cancel</button>
        <button type="button" className="button danger" onClick={() => { setConfirmReset(false); setDraft(defaults); onReset() }}>Reset demo</button>
      </div>
    </Modal>}
  </form>
}
