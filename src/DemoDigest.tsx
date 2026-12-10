import { useState } from 'react'
import { Image, Mail, MessageCircle } from 'lucide-react'
import { Modal } from './RecordForm'
import { defaults, expiryKey, formatExpiry, monthNames, remaining, statusOf, type RecordEntry, type Settings } from './inventory'

function endOfBatch(record: RecordEntry) {
  const key = expiryKey(record)
  return record.expiry.type === 'month' ? key + '-31' : key
}

type Channel = 'email' | 'telegram'
type Scenario = 'current' | 'no-due' | 'empty'

export function DemoDigest({ records, today, settings, initialChannel, onClose }: {
  records: RecordEntry[]; today: string; settings: Settings; initialChannel: Channel; onClose: () => void
}) {
  const [channel, setChannel] = useState<Channel>(initialChannel)
  const [scenario, setScenario] = useState<Scenario>('current')
  const [hasProof, setHasProof] = useState(true)
  const [showProof, setShowProof] = useState(false)
  const [year, month] = today.split('-')
  const sorted = [...records].sort((a, b) => endOfBatch(a).localeCompare(endOfBatch(b)) || a.name.localeCompare(b.name))
  const priorities: RecordEntry[] = []
  const early: RecordEntry[] = []
  let inStock = 0
  for (const record of sorted) {
    const status = statusOf(record, today, defaults)
    if (status === 'deleted' || status === 'disposed' || status === 'sold') continue
    inStock += 1
    if (scenario !== 'current' || status === 'expired') continue
    const nearEnabled = channel === 'telegram' || settings.notifyNear
    const earlyEnabled = channel === 'telegram' || settings.notifyEarly
    if (status === 'near' && nearEnabled) priorities.push(record)
    else if ((status === 'near' || status === 'early') && earlyEnabled) early.push(record)
  }
  const sections = [
    { label: 'Within 3 months', batches: priorities },
    { label: channel === 'email' && !settings.notifyNear ? 'Within 6 months' : 'Over 3 months, up to 6 months', batches: early },
  ]
  const empty = scenario === 'empty' || (scenario === 'current' && !inStock)
  const nothingDue = !priorities.length && !early.length
  const message = empty
    ? 'No active stock is recorded. Add or update your inventory when stock is available.'
    : `No batches are due to expire within ${channel === 'email' ? 'the enabled reminder periods' : 'six months'}.`

  return <Modal title="Monthly reminder preview" description="Interactive simulation. No email or Telegram message is sent." onClose={onClose}>
    <div className="modal-body reminder-preview">
      <div className="channel-tabs" role="group" aria-label="Reminder channel">
        <button type="button" aria-pressed={channel === 'email'} onClick={() => setChannel('email')}><Mail size={17} />Email</button>
        <button type="button" aria-pressed={channel === 'telegram'} onClick={() => setChannel('telegram')}><MessageCircle size={17} />Telegram</button>
      </div>
      <label className="preview-scenario">Preview scenario<select value={scenario} onChange={event => setScenario(event.target.value as Scenario)}>
        <option value="current">My demo inventory</option><option value="no-due">Stock with nothing due</option><option value="empty">No active stock</option>
      </select></label>
      {scenario !== 'current' && <p className="field-note">Example scenario only. Your saved records stay unchanged.</p>}
      {channel === 'email'
        ? <article className="email-preview" aria-label="Simulated reminder email">
          <div className="email-envelope"><span className="reminder-preview-badge"><Mail size={14} aria-hidden="true" /> EMAIL PREVIEW</span>
            <h3>ExpiryTrack - Monthly Stock Update</h3>
            <p><strong>From:</strong> ExpiryTrack &lt;reminders@expirytrack.example&gt;</p>
            <p><strong>To:</strong> visitor@example.com</p>
          </div>
          <div className="email-content"><h3>ExpiryTrack | Monthly stock update</h3><p>{monthNames[Number(month) - 1]} {year}</p>
            {nothingDue ? <p className="empty-checkin">{message}</p> : sections.filter(section => section.batches.length).map(({ label, batches }) => <section key={label}>
              <h4>{label}</h4><div className="email-table-wrap"><table><thead><tr><th>Product / SKU</th><th>Expiry</th><th>Stock</th><th>Remaining</th></tr></thead>
                <tbody>{batches.map(batch => <tr key={batch.id}><td><strong>{batch.name}</strong><small>{batch.sku}</small></td><td>{formatExpiry(batch)}</td><td>{batch.stock}</td><td>{remaining(batch, today)}</td></tr>)}</tbody>
              </table></div>
            </section>)}
          </div>
        </article>
        : <><article className="digest-message" aria-label="Simulated Telegram message">
          <header className="telegram-envelope"><span className="reminder-preview-badge"><MessageCircle size={14} aria-hidden="true" /> TELEGRAM PREVIEW</span><strong>ExpiryTrack | Monthly stock update</strong><p>{monthNames[Number(month) - 1]} {year}</p></header>
          <div className="digest-content">
          {nothingDue ? <p>{message}</p> : sections.map(({ label, batches }) => <section key={label}>
            <h3>{label} <span>{batches.length}</span></h3>
            {!batches.length ? <p>None</p> : <ul>{batches.map(batch => <li key={batch.id}>
              <strong>{batch.name}</strong><span>SKU: {batch.sku}</span><span>Expiry: {formatExpiry(batch)}</span><span>Stock: {batch.stock}</span>
            </li>)}</ul>}
          </section>)}</div>
        </article>
        <section className="delivery-proof" aria-label="Telegram test illustration">
          <h3>Telegram test example</h3><p>Anonymous illustration of the test-message layout. The interactive preview above uses your demo inventory; this image is a static example.</p>
          <button type="button" className="button secondary proof-toggle" aria-expanded={showProof} aria-controls="telegram-test-image" onClick={() => setShowProof(value => !value)}>
            <Image size={17} aria-hidden="true" />{showProof ? 'Hide example image' : 'View example image'}
          </button>
          {showProof && <div id="telegram-test-image" className="proof-image-panel">{hasProof ? <img src="/reminders/telegram-example.svg" alt="Anonymous Telegram-style illustration of product and empty-stock test messages" onError={() => setHasProof(false)} />
            : <div className="proof-placeholder"><Image size={28} /><strong>Telegram test example</strong><span>Image coming soon</span></div>}</div>}
        </section></>}
      <p className="preview-note">In production: an automatic update on the 1st of each month, even with no qualifying stock. Here, previews run on demand. Already-expired batches are reviewed separately.</p>
    </div>
    <div className="modal-footer"><button type="button" className="button primary" onClick={onClose}>Done</button></div>
  </Modal>
}
