import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, Bell, BellRing, CalendarClock, CalendarDays, Check, ChevronRight, CircleAlert, CircleHelp,
  ClipboardList, Clock3, LayoutDashboard, Package, PackageCheck, PackageX,
  Pencil, Plus, Search, Settings2, Trash2, TriangleAlert, X,
} from 'lucide-react'
import { InventoryList, StatusBadge } from './InventoryList'
import { Modal, RecordForm } from './RecordForm'
import { ReminderSettings } from './ReminderSettings'
import { DemoDigest } from './DemoDigest'
import { type RecordAction } from './domain'
import { repository } from './repository'
import { useInventory } from './useInventory'
import {
  defaults, dueBy, expiryKey, formatDate, formatExpiry, money, monthNames, nearest, periodEnd, remaining,
  shiftDays, statusLabels, subtotal, typeLabels,
  type Period, type RecordDraft, type RecordEntry, type Status,
} from './inventory'
import './styles.css'

const pages = [
  { id: 'dashboard', label: 'Dashboard', mobile: 'Home', icon: LayoutDashboard },
  { id: 'records', label: 'All Records', mobile: 'Records', icon: ClipboardList },
  { id: 'soon', label: 'Expiring Soon', mobile: 'Soon', icon: CalendarClock },
  { id: 'expired', label: 'Expired Products', mobile: 'Expired', icon: PackageX },
  { id: 'settings', label: 'Reminder Settings', mobile: 'Settings', icon: Settings2 },
] as const
type Page = typeof pages[number]['id']
type RecordFilter = Status | 'all' | 'active'
type Overlay = { kind: 'add' } | { kind: 'digest'; channel: 'telegram' | 'email' } | { kind: 'view' | 'edit'; id: string }
  | { kind: 'confirm'; id: string; action: RecordAction; version: string }
const recordActions = {
  Deleted: { title: 'Delete this batch?', button: 'Delete record', detail: 'You can restore this batch from Deleted records.' },
  Disposed: { title: 'Mark batch as disposed?', button: 'Confirm disposal', detail: 'The record will move to the disposed archive.' },
  'Sold out': { title: 'Mark this batch as sold out?', button: 'Confirm sold out', detail: 'This sets quantity in stock to zero. Quantity sold stays as entered.' },
  Restored: { title: 'Restore this batch?', button: 'Restore record', detail: 'The batch will return to its previous stock or disposal status.' },
}

function pageFromHash(): Page {
  return pages.find(page => '#' + page.id === location.hash)?.id ?? 'dashboard'
}

function AddedRecordPrompt({ name, onView, onDismiss }: { name: string; onView: () => void; onDismiss: () => void }) {
  const duration = 8000
  const [remaining, setRemaining] = useState(duration)
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (focused) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      setRemaining(value => Math.max(0, value - elapsed))
    }, 100)
    return () => window.clearInterval(timer)
  }, [focused])
  useEffect(() => { if (remaining === 0) onDismiss() }, [remaining, onDismiss])
  return <aside className="added-record-prompt" aria-label="Record added confirmation"
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
    <div className="added-prompt-content"><Check size={20} aria-hidden="true" /><div><p role="status"><strong>Record added</strong></p><p className="added-record-name">{name}</p>
      <button className="added-record-link" onClick={onView}>Check your added record <ChevronRight size={17} aria-hidden="true" /></button></div>
      <button className="icon-button" aria-label="Dismiss record confirmation" onClick={onDismiss}><X size={17} /></button></div>
    <div className="added-prompt-track" aria-hidden="true"><span style={{ width: `${remaining / duration * 100}%` }} /></div>
  </aside>
}

function App() {
  const { snapshot, acceptSnapshot, loadIssue, error, clearError, loading, busy, refresh, perform } = useInventory()
  const { today = '', records = [], settings = defaults, notifications = [], activity = [] } = snapshot ?? {}
  const blocked = loading || Boolean(loadIssue)
  const [page, setPage] = useState(pageFromHash)
  const [overlay, setOverlay] = useState<Overlay>()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<RecordFilter>('all')
  const [monthFilter, setMonthFilter] = useState('')
  const [sort, setSort] = useState('newest')
  const [period, setPeriod] = useState<Period>('early')
  const [customDays, setCustomDays] = useState('90')
  const [archive, setArchive] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [toast, setToast] = useState('')
  const [addedRecord, setAddedRecord] = useState<{ id: string; name: string }>()
  const notificationArea = useRef<HTMLDivElement>(null)
  const bellButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const update = () => { setPage(pageFromHash()); setShowNotifications(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (!showNotifications) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !notificationArea.current?.contains(event.target)) setShowNotifications(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setShowNotifications(false); bellButton.current?.focus() }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [showNotifications])

  const byStatus = (status: Status) => records.filter(record => record.status === status)
  const upcoming = [...byStatus('near'), ...byStatus('early'), ...byStatus('normal')].sort(nearest)
  const expired = byStatus('expired').sort(nearest)
  const disposed = byStatus('disposed').sort(nearest)
  const count30 = upcoming.filter(record => dueBy(record, shiftDays(today, 30))).length
  const count60 = upcoming.filter(record => dueBy(record, shiftDays(today, 60))).length
  const cutoff = today && periodEnd(period, today, settings, Math.min(3660, Math.max(1, Math.floor(Number(customDays) || 1))))
  const soonResults = upcoming.filter(record => period === 'near' ? record.status === 'near'
    : period === 'early' ? record.status === 'near' || record.status === 'early' : dueBy(record, cutoff))
  const selected = overlay && 'id' in overlay ? records.find(record => record.id === overlay.id) : undefined
  const currentPage = pages.find(item => item.id === page)!
  const query = search.trim().toLocaleLowerCase()
  const matching = records.filter(record => (
    (record.sku.toLocaleLowerCase().includes(query) || record.name.toLocaleLowerCase().includes(query)) &&
    (statusFilter === 'all' ? record.status !== 'deleted' : statusFilter === 'active'
      ? record.stock > 0 && !record.disposedOn && !record.deletedOn : record.status === statusFilter) &&
    (!monthFilter || expiryKey(record).slice(5, 7) === monthFilter)
  )).sort(sort === 'newest' ? (a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || nearest(a, b) : sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : sort === 'sku'
    ? (a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }) : nearest)

  const unread = notifications.filter(item => !item.read).length

  function navigate(next: Page) {
    clearError()
    setPage(next)
    setShowNotifications(false)
    location.hash = next
    window.scrollTo(0, 0)
  }
  function openSoon(next: Period) { setPeriod(next); navigate('soon') }
  function openExpired() { setArchive(false); navigate('expired') }
  function openRecords(status: RecordFilter) { setStatusFilter(status); setSearch(''); setMonthFilter(''); navigate('records') }
  function view(id: string) { clearError(); setShowNotifications(false); setOverlay({ kind: 'view', id }) }
  function close() { setOverlay(undefined) }
  function save(draft: RecordDraft, requestId: string, id?: string, version?: string) {
    void perform(() => repository.save(draft, requestId, id, version), latest => {
      acceptSnapshot(latest)
      close()
      if (id) setToast('Record updated.')
      else { setToast(''); setAddedRecord({ id: requestId, name: draft.name }) }
    }, false)
  }
  function confirm(record: RecordEntry, action: RecordAction) {
    clearError()
    setOverlay({ kind: 'confirm', id: record.id, version: record.updatedAt ?? '', action })
  }

  const metrics = [
    { label: 'Active records', value: upcoming.length + expired.length, description: 'Batches with stock', icon: Package, tone: 'mint', action: () => openRecords('active') },
    { label: `Within ${settings.near} months`, value: byStatus('near').length, description: 'High priority', icon: CalendarClock, tone: 'orange', action: () => openSoon('near') },
    { label: `${settings.near}–${settings.early} months`, value: byStatus('early').length, description: 'Approaching expiry', icon: Clock3, tone: 'amber', action: () => openRecords('early') },
    { label: 'Expired products', value: expired.length, description: 'Review for disposal', icon: CircleAlert, tone: 'rose', action: openExpired },
    { label: 'Sold out', value: byStatus('sold').length, description: 'No stock remaining', icon: PackageCheck, tone: 'blue', action: () => openRecords('sold') },
  ]
  const priorities = [
    { label: 'Already expired', count: expired.length, icon: CircleAlert, tone: 'rose', action: openExpired },
    { label: 'Within 30 days', count: count30, icon: CalendarClock, tone: 'orange', action: () => openSoon('30') },
    { label: 'Within 60 days', count: count60, icon: CalendarDays, tone: 'amber', action: () => openSoon('60') },
  ]
  const titles = {
    dashboard: ['Expiry overview', 'Monitor stock batches and see what needs your attention.'],
    records: ['All records', 'Manage expiry information for each stock batch.'],
    soon: ['Expiring soon', 'Review upcoming expiry dates, starting with the closest.'],
    expired: ['Expired products', 'Review expired stock and record disposals.'],
    settings: ['Reminder settings', 'Configure in-app alerts and manage your demo data.'],
  }
  const periodLabels: [Period, string][] = [
    ['30', '30 days'], ['60', '60 days'], ['near', `${settings.near} months`], ['early', `${settings.early} months`], ['custom', 'Custom'],
  ]

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
    <aside className="sidebar">
      <a className="brand" href="#dashboard" aria-label="ExpiryTrack dashboard" onClick={event => { event.preventDefault(); navigate('dashboard') }}><span className="brand-icon"><CalendarClock size={22} /></span><span>ExpiryTrack<small>PRODUCT EXPIRY TRACKER</small></span></a>
      <nav aria-label="Main navigation">
        {pages.map(({ id, label, mobile, icon: Icon }) => <a key={id} href={`#${id}`} onClick={event => { event.preventDefault(); navigate(id) }} className={page === id ? 'active' : ''} aria-current={page === id ? 'page' : undefined} title={label}><Icon size={19} /><span className="nav-label">{label}</span><span className="mobile-label">{mobile}</span></a>)}
      </nav>
      <div className="sidebar-footer">
        <div className="demo-info"><CircleHelp size={17} /><div><strong>Portfolio demo</strong><small>Sample inventory. Changes stay in this browser.</small></div></div>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{currentPage.label}</strong></div>
        <a className="mobile-brand brand" href="#dashboard" onClick={event => { event.preventDefault(); navigate('dashboard') }}><span className="brand-icon"><CalendarClock size={19} /></span>ExpiryTrack</a>
        <div className="top-actions">
          {today && <span className="today"><CalendarDays size={16} />{formatDate(today)}</span>}
          <div className="notification-area" ref={notificationArea}>
            <button ref={bellButton} className="icon-button bell" disabled={!snapshot} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={showNotifications} aria-controls={showNotifications ? 'notifications' : undefined} onClick={() => { clearError(); setShowNotifications(!showNotifications) }}><Bell size={20} />{unread > 0 && <span className="unread-dot" />}</button>
            {showNotifications && <section id="notifications" className="notification-panel" aria-label="Notification centre">
              <div className="notifications-header"><div><h2>Notifications</h2><p>Expiry reminders and alerts</p></div><button className="text-button" disabled={!unread || busy || blocked} onClick={() => perform(() => repository.markRead(notifications.filter(item => !item.read).map(item => item.id)))}>Mark all as read</button></div>
              {error && <p className="notification-error form-error" role="alert">{error}</p>}
              <div className="notification-list">
                {!notifications.length && <div className="empty"><Bell size={24} /><p>No reminders right now.</p></div>}
                {notifications.map(({ id, recordId, title, message, kind, read }) => <div key={id} className={read ? 'notice' : 'notice unread'}>
                  <span className={`section-icon ${kind === 'EXPIRED' ? 'rose' : 'amber'}`}><BellRing size={16} /></span>
                  <div><strong>{title}</strong><small>{message}</small>{recordId && records.some(record => record.id === recordId) && <button className="text-button" disabled={busy || blocked} onClick={() => read ? view(recordId) : perform(() => repository.markRead([id]), () => view(recordId))}>View record</button>}</div>
                  {!read && <button className="icon-button" disabled={busy || blocked} aria-label={`Mark ${title} notification as read`} onClick={() => perform(() => repository.markRead([id]))}><Check size={17} /></button>}
                </div>)}
              </div>
            </section>}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <div className="page-heading">
          <div><h1>{titles[page][0]}</h1><p>{titles[page][1]}</p></div>
          {page !== 'settings' && snapshot && <button className="button primary add-button" disabled={busy || blocked} onClick={() => { clearError(); setOverlay({ kind: 'add' }) }}><Plus size={19} />Add record</button>}
        </div>
        <p className="mobile-demo">Portfolio demo · Changes stay in this browser</p>
        {loading && !snapshot && <div className="panel empty" role="status">Loading ExpiryTrack…</div>}
        {loadIssue && <section className="panel connection-issue" role="alert">
          <div><strong>Unable to refresh workspace</strong><p>{loadIssue}</p></div>
          <button className="button secondary" disabled={busy || loading} onClick={refresh}>{loading ? 'Refreshing…' : 'Retry'}</button>
        </section>}
        {snapshot && <>

        {page === 'dashboard' && <>
          <section className="demo-preview panel">
            <div className="section-title"><div className="section-icon mint"><CalendarClock size={20} /></div>
              <div><h2>Monthly stock check-in</h2><p>Explore email and Telegram updates using your demo inventory.</p></div>
            </div>
            <button className="button secondary" onClick={() => setOverlay({ kind: 'digest', channel: 'email' })}>Preview reminder</button>
          </section>
          <div className="metrics">
            {metrics.map(({ label, value, description, icon: Icon, tone, action }) => <button type="button" className="metric" key={label} onClick={action}>
              <span className="metric-top"><span className={`section-icon ${tone}`}><Icon size={20} /></span><ChevronRight size={16} className="metric-chevron" /></span>
              <strong>{value}</strong><span className="metric-label">{label}</span><small>{description}</small>
            </button>)}
          </div>
          <section className="panel attention">
            <div className="section-heading"><div className="section-title"><span className="section-icon orange"><TriangleAlert size={20} /></span><div><h2>Needs attention</h2><p>Start with expired stock, then review the nearest expiry dates.</p></div></div></div>
            <div className="priorities">
              {priorities.map(({ label, count, icon: Icon, tone, action }) => <button key={label} className={`priority ${tone}`} onClick={action}><Icon size={19} /><span><strong>{label}</strong><small>{count} {count === 1 ? 'batch' : 'batches'}</small></span><ChevronRight size={16} /></button>)}
            </div>
          </section>
          <div className="dashboard-bottom">
            <section className="panel upcoming-panel">
              <div className="section-heading"><div><h2>Upcoming expiry</h2><p>Next batches to expire</p></div><button className="button secondary small-button" onClick={() => openSoon('early')}>View upcoming</button></div>
              <InventoryList variant="upcoming" records={upcoming.slice(0, 5)} settings={settings} today={today} onView={view} empty="No upcoming expiry records." />
            </section>
            <section className="panel activity-panel">
              <div className="section-heading"><div className="section-title"><span className="section-icon mint"><Activity size={19} /></span><div><h2>Recent activity</h2><p>Latest record changes</p></div></div></div>
              <ol className="activity-list">{activity.slice(0, 4).map(item => {
                const Icon = { Added: Plus, Updated: Pencil, Deleted: Trash2, Disposed: PackageCheck }[item.action as 'Added' | 'Updated' | 'Deleted' | 'Disposed'] ?? Activity
                const label = ['Added', 'Updated', 'Deleted', 'Disposed', 'Restored'].includes(item.action) ? `${item.action} record` : item.action
                return <li key={item.id}><span className="activity-icon"><Icon size={15} /></span><div><strong>{label}</strong><span>{item.name}</span><small>{item.date === today ? 'Today' : formatDate(item.date)}</small></div></li>
              })}</ol>
              {!activity.length && <div className="empty">No activity yet.</div>}
            </section>
          </div>
        </>}

        {page === 'records' && <section className="panel">
          <div className="filter-bar">
            <label className="search"><Search size={18} /><input type="search" aria-label="Search by product or SKU" placeholder="Search product or SKU…" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <label>Status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value as RecordFilter)}><option value="all">All statuses</option><option value="active">Active batches</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Expiry month<select value={monthFilter} onChange={event => setMonthFilter(event.target.value)}><option value="">All months</option>{monthNames.map((name, index) => <option key={name} value={String(index + 1).padStart(2, '0')}>{name}</option>)}</select></label>
            <label>Sort by<select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Newest added</option><option value="expiry">Expiry date</option><option value="name">Product name</option><option value="sku">SKU</option></select></label>
          </div>
          <div className="list-summary"><span>{matching.length} {matching.length === 1 ? 'record' : 'records'}</span>
            {statusFilter === 'all' && !search && !monthFilter
              ? <button className="text-button" onClick={() => openRecords('deleted')}>Deleted records</button>
              : <button className="text-button" onClick={() => openRecords('all')}>Clear filters</button>}
          </div>
          <InventoryList records={matching} today={today} settings={settings} onView={view} />
        </section>}

        {page === 'soon' && <section className="panel">
          <div className="section-heading"><div><h2>Upcoming batches</h2><p>Month-only reminders use the start of the recorded month.</p></div></div>
          <div className="period-bar" aria-label="Expiry period">{periodLabels.map(([value, label]) => <button key={value} aria-pressed={period === value} className={period === value ? 'selected' : ''} onClick={() => setPeriod(value)}>{label}</button>)}</div>
          {period === 'custom' && <div className="custom-period"><label>Days ahead<input type="number" value={customDays} min="1" max="3660" onChange={event => setCustomDays(event.target.value)} /></label>{(+customDays < 1 || +customDays > 3660 || !Number.isInteger(+customDays)) && <p className="form-error">Enter a whole number from 1 to 3,660.</p>}</div>}
          <InventoryList variant="upcoming" records={period === 'custom' && (+customDays < 1 || +customDays > 3660 || !Number.isInteger(+customDays)) ? [] : soonResults} today={today} settings={settings} onView={view} empty="No batches to show for this period." />
        </section>}

        {page === 'expired' && <section className="panel">
          <div className="period-bar archive-bar" aria-label="Expired record view">
            <button aria-pressed={!archive} className={!archive ? 'selected' : ''} onClick={() => setArchive(false)}>Awaiting disposal <span>{expired.length}</span></button>
            <button aria-pressed={archive} className={archive ? 'selected' : ''} onClick={() => setArchive(true)}>Disposed <span>{disposed.length}</span></button>
          </div>
          <InventoryList variant="expired" records={archive ? disposed : expired} today={today} settings={settings} onView={view} empty={archive ? 'No disposed records yet.' : 'No expired batches awaiting disposal.'} />
        </section>}

        {page === 'settings' && <ReminderSettings key={settings.updatedAt || 'initial-settings'} settings={settings} records={records}
          busy={busy} blocked={blocked} error={showNotifications ? '' : error}
          onSave={update => perform(() => repository.saveSettings(update), () => setToast('Settings saved.'))}
          onReset={() => perform(() => repository.reset(), () => { setStatusFilter('all'); setSearch(''); setMonthFilter(''); setToast('Sample inventory restored.') })} />}
        </>}
      </main>
    </div>

    {overlay?.kind === 'digest' && <DemoDigest records={records} today={today} settings={settings} initialChannel={overlay.channel} onClose={close} />}
    {overlay?.kind === 'add' && <RecordForm today={today} onClose={close} onSave={save} saving={busy} blocked={blocked} serverError={error || loadIssue} />}
    {overlay?.kind === 'edit' && selected && <RecordForm key={selected.id} record={selected} today={today} onClose={close} onSave={save} saving={busy} blocked={blocked} serverError={error || loadIssue} />}
    {overlay?.kind === 'view' && selected && <Modal title={selected.name} description={`SKU ${selected.sku}`} onClose={close}>
      <div className="modal-body">
        <div className="record-status"><StatusBadge status={selected.status ?? 'normal'} /><span className={`precision ${selected.expiry.type}`}>{typeLabels[selected.expiry.type]}</span></div>
        <dl className="record-details">
          <div><dt>Expiry</dt><dd>{formatExpiry(selected)}</dd></div>
          <div><dt>Remaining time</dt><dd>{remaining(selected, today)}</dd></div>
          <div><dt>In stock</dt><dd>{selected.stock}</dd></div>
          <div><dt>Quantity sold</dt><dd>{selected.sold}</dd></div>
          <div><dt>Unit cost</dt><dd>{money(selected.cost)}</dd></div>
          <div><dt>Stock subtotal</dt><dd>{money(subtotal(selected))}</dd></div>
          <div><dt>Date checked</dt><dd>{selected.checked ? formatDate(selected.checked) : '—'}</dd></div>
          {selected.expiry.type === 'estimated' && <div><dt>Estimated duration</dt><dd>{selected.expiry.amount} {selected.expiry.unit}</dd></div>}
          {selected.identifiedOn && <div><dt>Identified as expired</dt><dd>{formatDate(selected.identifiedOn)}</dd></div>}
          {selected.disposedOn && <div><dt>Disposed on</dt><dd>{formatDate(selected.disposedOn)}</dd></div>}
          {selected.deletedOn && <div><dt>Deleted on</dt><dd>{formatDate(selected.deletedOn)}</dd></div>}
          {selected.notes && <div className="wide"><dt>Notes</dt><dd>{selected.notes}</dd></div>}
        </dl>
      </div>
      <div className="modal-footer details-footer">
        {selected.deletedOn
          ? <button className="button primary" disabled={busy || blocked} onClick={() => confirm(selected, 'Restored')}>Restore record</button>
          : <>
            <button className="button delete-button" disabled={busy || blocked} onClick={() => confirm(selected, 'Deleted')}><Trash2 size={16} />Delete</button>
            {selected.status === 'expired' && <button className="button secondary" disabled={busy || blocked} onClick={() => confirm(selected, 'Disposed')}>Mark as disposed</button>}
            {selected.stock > 0 && !selected.disposedOn && <button className="button secondary" disabled={busy || blocked} onClick={() => confirm(selected, 'Sold out')}>Mark as sold out</button>}
            <button className="button primary" disabled={busy || blocked} onClick={() => { clearError(); setOverlay({ kind: 'edit', id: selected.id }) }}><Pencil size={16} />Edit record</button>
          </>}
      </div>
    </Modal>}
    {overlay?.kind === 'confirm' && selected && <Modal key={overlay.action} compact title={recordActions[overlay.action].title} onClose={close} busy={busy}>
      <div className="modal-body"><p><strong>{selected.name}</strong><br />SKU {selected.sku} · {formatExpiry(selected)} ({typeLabels[selected.expiry.type]})</p><p className="field-note">{recordActions[overlay.action].detail}</p>
        {(error || loadIssue) && <p className="field-note form-error" role="alert">{error || loadIssue}</p>}
      </div>
      <div className="modal-footer"><button autoFocus className="button secondary" disabled={busy} onClick={() => view(selected.id)}>Cancel</button>
        <button className={`button ${overlay.action === 'Deleted' ? 'danger' : 'primary'}`} disabled={busy || blocked}
          onClick={() => perform(() => repository.change(selected.id, overlay.version, overlay.action), () => {
            setToast(overlay.action === 'Sold out' ? 'Record marked as sold out.' : `Record ${overlay.action.toLowerCase()}.`)
            close()
          })}>{busy ? 'Saving…' : recordActions[overlay.action].button}</button>
      </div>
    </Modal>}
    {addedRecord && <AddedRecordPrompt key={addedRecord.id} name={addedRecord.name}
      onView={() => { setSort('newest'); openRecords('all'); setAddedRecord(undefined) }} onDismiss={() => setAddedRecord(undefined)} />}
    {toast && <div className="toast" role="status"><Check size={18} />{toast}<button className="icon-button" aria-label="Dismiss message" onClick={() => setToast('')}><X size={17} /></button></div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
