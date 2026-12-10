import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CalendarDays, CalendarRange, Clock3, X } from 'lucide-react'
import { estimatedDate, formatDate, money, monthNames, validDate, type Expiry, type RecordDraft, type RecordEntry, type Unit } from './inventory'
import { requestToken } from './repository'

export function Modal({ title, description, onClose, children, compact = false, busy = false }: {
  title: string; description?: string; onClose: () => void; children: ReactNode; compact?: boolean; busy?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return <dialog ref={dialog} className={compact ? 'modal compact' : 'modal'} aria-labelledby="modal-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <div className="modal-heading">
      <div><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div>
      <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button>
    </div>
    {children}
  </dialog>
}

const modes = [
  { value: 'exact', label: 'Exact date', icon: CalendarDays },
  { value: 'month', label: 'Month & year', icon: CalendarRange },
  { value: 'estimated', label: 'Estimate', icon: Clock3 },
] as const
export function RecordForm({ record, today, onClose, onSave, saving, blocked, serverError }: {
  record?: RecordEntry; today: string; onClose: () => void; saving: boolean; blocked: boolean; serverError: string
  onSave: (draft: RecordDraft, requestId: string, id?: string, version?: string) => void
}) {
  const [requestId] = useState(requestToken)
  const [version] = useState(record?.updatedAt)
  const initial = record?.expiry
  const [mode, setMode] = useState<Expiry['type']>(initial?.type ?? 'exact')
  const [date, setDate] = useState(initial?.type === 'exact' ? initial.date : '')
  const [month, setMonth] = useState(initial?.type === 'month' ? initial.month.slice(5) : '')
  const [year, setYear] = useState(initial?.type === 'month' ? initial.month.slice(0, 4) : today.slice(0, 4))
  const [checked, setChecked] = useState(record?.checked ?? today)
  const [amount, setAmount] = useState(initial?.type === 'estimated' ? String(initial.amount) : '')
  const [unit, setUnit] = useState<Unit>(initial?.type === 'estimated' ? initial.unit : 'days')
  const [stock, setStock] = useState(record ? String(record.stock) : '')
  const [cost, setCost] = useState(record?.cost == null ? '' : String(record.cost))
  const [error, setError] = useState('')
  const numericAmount = Number(amount)
  const canEstimate = validDate(checked) && Number.isInteger(numericAmount) && numericAmount > 0 && numericAmount <= 100000
  const calculated = canEstimate ? estimatedDate(checked, numericAmount, unit) : ''
  const hasEstimate = validDate(calculated)
  const total = cost.trim() ? Math.round(Number(cost) * 100) * Number(stock) / 100 : null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || blocked) return
    const data = new FormData(event.currentTarget)
    const sku = String(data.get('sku')).trim()
    const name = String(data.get('name')).trim()
    const sold = Number(data.get('sold'))
    setError('')
    if (!sku || !name) return setError('Enter a SKU and product name.')
    if (!stock || !Number.isSafeInteger(Number(stock)) || Number(stock) < 0 || !Number.isSafeInteger(sold) || sold < 0) {
      return setError('Enter non-negative whole numbers for stock and quantity sold.')
    }
    if (cost && (!Number.isFinite(Number(cost)) || Number(cost) < 0 || !Number.isFinite(total))) {
      return setError('Enter a valid, non-negative unit cost.')
    }
    if (checked && !validDate(checked)) return setError('Enter a valid date checked.')
    let expiry: Expiry
    if (mode === 'exact') {
      if (!validDate(date)) return setError('Choose a valid exact expiry date.')
      expiry = { type: 'exact', date }
    } else if (mode === 'month') {
      if (!month || !validDate(`${year}-${month}-01`)) return setError('Choose a month and enter a valid four-digit year.')
      expiry = { type: 'month', month: `${year}-${month}` }
    } else {
      if (!hasEstimate) return setError('Enter a valid date checked and a positive whole duration that yields a valid date.')
      expiry = { type: 'estimated', amount: numericAmount, unit }
    }
    onSave({
      sku, name, expiry, checked,
      stock: Number(stock), sold, cost: cost ? Number(cost) : null, notes: String(data.get('notes')).trim(),
    }, requestId, record?.id, version)
  }

  return <Modal title={record ? 'Edit record' : 'Add record'} description="Track expiry for one stock batch." onClose={onClose} busy={saving}>
    <form onSubmit={submit}>
      <div className="modal-body form-grid">
        <label>SKU<input name="sku" required maxLength={40} defaultValue={record?.sku} placeholder="e.g. DEMO-101" /></label>
        <label>Product name<input name="name" required maxLength={120} defaultValue={record?.name} placeholder="e.g. Aloe Cooling Gel" /></label>
        <fieldset className="wide expiry-fields">
          <legend>Expiry information</legend>
          <div className="segmented">
            {modes.map(({ value, label, icon: Icon }) => <label key={value} className={mode === value ? 'picked' : ''}>
              <input type="radio" name="mode" checked={mode === value} onChange={() => { setMode(value); setError('') }} />
              <Icon size={16} />{label}
            </label>)}
          </div>
          {mode === 'exact' && <label>Exact expiry date<input type="date" required min="1000-01-01" max="9999-12-31" value={date} onChange={event => setDate(event.target.value)} /></label>}
          {mode === 'month' && <>
            <div className="form-grid">
              <label>Expiry month<select required value={month} onChange={event => setMonth(event.target.value)}>
                <option value="">Select month</option>{monthNames.map((name, index) => <option key={name} value={String(index + 1).padStart(2, '0')}>{name}</option>)}
              </select></label>
              <label>Expiry year<input inputMode="numeric" required pattern="[1-9][0-9]{3}" maxLength={4} value={year} onChange={event => setYear(event.target.value)} /></label>
            </div>
            <p className="field-note">Reminders use the start of the recorded month. The batch expires after the month ends.</p>
          </>}
          {mode === 'estimated' && <>
            <div className="form-grid">
              <label>Estimated expiry in<input type="number" required min="1" max="100000" step="1" placeholder="e.g. 3" value={amount} onChange={event => setAmount(event.target.value)} /></label>
              <label>Duration unit<select value={unit} onChange={event => setUnit(event.target.value as Unit)}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option></select></label>
            </div>
            <p className="field-note">{hasEstimate ? `Estimated expiry · ${formatDate(calculated)}` : 'The estimate starts from the date checked below.'}</p>
          </>}
        </fieldset>
        <label>Date checked{mode === 'estimated' && ' (reference date)'}<input type="date" required={mode === 'estimated'} min="1000-01-01" max="9999-12-31" value={checked} onChange={event => setChecked(event.target.value)} /></label>
        <label>Quantity in stock<input type="number" required min="0" step="1" value={stock} onChange={event => setStock(event.target.value)} placeholder="0" /></label>
        <label>Quantity sold<input name="sold" type="number" min="0" step="1" defaultValue={record?.sold ?? 0} /></label>
        <label>Unit cost (RM)<input type="number" min="0" step="0.01" value={cost} onChange={event => setCost(event.target.value)} placeholder="Optional" /></label>
        <div className="subtotal wide"><span>Stock subtotal</span><strong>{Number.isFinite(total) ? money(total) : '—'}</strong></div>
        <label className="wide">Notes<textarea name="notes" rows={2} maxLength={500} defaultValue={record?.notes} placeholder="Optional" /></label>
        {(error || serverError) && <p className="form-error wide" role="alert">{error || serverError}</p>}
      </div>
      <div className="modal-footer"><button type="button" className="button secondary" disabled={saving} onClick={onClose}>Cancel</button><button className="button primary" type="submit" disabled={saving || blocked}>{saving ? 'Saving…' : record ? 'Save changes' : 'Add record'}</button></div>
    </form>
  </Modal>
}
