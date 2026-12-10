import { Eye, PackageOpen } from 'lucide-react'
import { formatDate, formatExpiry, money, remaining, statusLabels, statusOf, subtotal, typeLabels, type RecordEntry, type Settings, type Status } from './inventory'

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status-badge ${status}`}>{statusLabels[status]}</span>
}

export function InventoryList({ records, settings, today, onView, variant = 'full', empty = 'No records match the current filters.' }: {
  records: RecordEntry[]; settings: Settings; today: string; onView: (id: string) => void
  variant?: 'full' | 'upcoming' | 'expired'; empty?: string
}) {
  const full = variant === 'full'
  const expired = variant === 'expired'
  if (!records.length) return <div className="empty"><PackageOpen size={28} /><p>{empty}</p></div>
  return <table className="inventory-table">
    <thead><tr>
      <th>Product / SKU</th><th>Expiry</th><th>In stock</th>
      {full && <th>Sold</th>}
      {(full || expired) && <th>Unit cost</th>}
      {full && <th>Subtotal</th>}
      {expired ? <th>Identified</th> : <th>Remaining</th>}
      <th>Status</th><th className="action-cell">Action</th>
    </tr></thead>
    <tbody>{records.map(record => {
      const status = record.status ?? statusOf(record, today, settings)
      return <tr key={record.id}>
        <td className="product-cell"><strong>{record.name}</strong><small>{record.sku}</small></td>
        <td data-label="Expiry"><span>{formatExpiry(record)}</span><small className={`precision ${record.expiry.type}`}>{typeLabels[record.expiry.type]}</small></td>
        <td data-label="In stock">{record.stock}</td>
        {full && <td data-label="Sold">{record.sold}</td>}
        {(full || expired) && <td data-label="Unit cost">{money(record.cost)}</td>}
        {full && <td data-label="Subtotal">{money(subtotal(record))}</td>}
        {expired
          ? <td data-label="Identified">{record.identifiedOn ? formatDate(record.identifiedOn) : '—'}</td>
          : <td data-label="Remaining">{remaining(record, today)}</td>}
        <td data-label="Status" className="status-cell"><StatusBadge status={status} /></td>
        <td className="action-cell"><button className="icon-button view-button" aria-label={`View ${record.name} · ${formatExpiry(record)}`} onClick={() => onView(record.id)}><Eye size={17} /><span>View</span></button></td>
      </tr>
    })}</tbody>
  </table>
}
