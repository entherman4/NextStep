import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, ChartNoAxesCombined, BriefcaseBusiness, CalendarDays, ClipboardCheck, LayoutDashboard, LogOut, Mail, Pencil, Plus, Search, Sparkles, Trash2, Trophy, UserRound, XCircle } from 'lucide-react'
import { ApplicationForm, Brand, CompanyIcon, DeadlineList, Modal, StatusPill } from './components'
import { blank, counts, deadlineQueue, formatDate, localDate, normalized, progressFor, responseStats, statuses, type Application, type ApplicationAction, type Entry, type Status } from './model'
import { message } from './client'
import { ImportEmail } from './ImportEmail'
import { InterviewPrep } from './InterviewPrep'
import { EmailDigest } from './EmailDigest'

const metrics = [
  { label: 'Total applications', key: 'total', Icon: BriefcaseBusiness, color: 'blue' },
  { label: 'Assessments', key: 'Assessment', Icon: ClipboardCheck, color: 'amber' },
  { label: 'Interviews', key: 'Interview', Icon: UserRound, color: 'purple' },
  { label: 'Offers', key: 'Offer', Icon: Trophy, color: 'green' },
  { label: 'Rejections', key: 'Rejected', Icon: XCircle, color: 'rose' },
] as const

type View = 'Overview' | 'Applications' | 'Deadlines' | 'Interview prep'
const menu = [{ label: 'Overview', Icon: LayoutDashboard }, { label: 'Applications', Icon: BriefcaseBusiness }, { label: 'Deadlines', Icon: CalendarDays }, { label: 'Interview prep', Icon: BookOpen }] as const

export function Dashboard({ rows, phase = 'ready', name, email, demo, onChange, onSignOut }: {
  rows: Entry[]
  phase?: 'ready' | 'loading' | 'error'
  name: string
  email?: string
  demo?: boolean
  onChange: (change: ApplicationAction) => Promise<unknown>
  onSignOut?: () => void
}) {
  const [view, setView] = useState<View>('Overview')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Status | 'All'>('All')
  const [form, setForm] = useState<{ application: Application; id: string; editing: boolean; note?: string } | null>(null)
  const [timelineId, setTimelineId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Entry | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [digestOpen, setDigestOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const summary = counts(rows)
  const responses = responseStats(rows)
  const timeline = rows.find(entry => entry.recordId === timelineId)
  const deadlines = deadlineQueue(rows)
  const dueSoon = deadlines.filter(({ data }) => {
    const days = Math.round((Date.parse(data.deadline) - Date.parse(localDate())) / 86400000)
    return days >= 0 && days <= 7
  }).length
  const visible = rows.filter(({ data }) => (filter === 'All' || data.status === filter) &&
    normalized([data.company, data.role, data.requisitionId, data.nextAction].join(' ')).includes(normalized(query)))

  function edit(entry: Entry) {
    setForm({ application: entry.data, id: entry.recordId, editing: true })
  }

  async function remove() {
    if (!deleting || deleteBusy) return
    setDeleteBusy(true)
    setError('')
    try {
      await onChange({ type: 'delete', id: deleting.recordId })
      setDeleting(null)
      setNotice('Application deleted.')
    } catch (error) {
      setError(message(error))
    } finally {
      setDeleteBusy(false)
    }
  }

  return <div className="it-shell">
    <aside className="it-sidebar">
      <Brand />
      <nav aria-label="Workspace">{menu.map(({ label, Icon }) => <button type="button" key={label} className={view === label ? 'active' : ''} aria-current={view === label ? 'page' : undefined} onClick={() => setView(label)}><Icon size={18} />{label}</button>)}</nav>
      <div className="it-profile">
        <span className="it-avatar">{name.slice(0, 1).toUpperCase() || 'I'}</span>
        <span><strong>{name}</strong><small>{demo ? 'Fictional demo' : email}</small></span>
        {onSignOut && <button className="it-icon-button" aria-label="Sign out" onClick={onSignOut}><LogOut size={17} /></button>}
      </div>
    </aside>
    <div className="it-main-column">
      <header className="it-topbar"><span>{view}</span>{demo ? <Link className="it-button" to="/home">Sign in <ArrowRight size={15} /></Link> :
        <button className="it-button" disabled={phase !== 'ready'} onClick={() => setDigestOpen(true)}><Mail size={16} />Email checklist</button>}</header>
      <main className="it-main">
        {view === 'Overview' ? <section className="it-banner">
          <div><h1>Your internship search, organized.</h1><p>Track applications, stay ahead of deadlines, and make your next move.</p></div>
          <div className="it-inline"><button className="it-button" disabled={phase !== 'ready'} onClick={() => setImporting(true)}><Sparkles size={16} /> {demo ? 'Try email import' : 'Import email'}</button><button className="it-button primary" disabled={phase !== 'ready'} onClick={() => setForm({ application: blank, id: crypto.randomUUID(), editing: false })}><Plus size={18} /> Add application</button></div>
        </section> : <section className="it-page-head">
          <div><h1>{view}</h1><p>{view === 'Applications' ? 'Manage every role in your internship search.' : view === 'Deadlines' ? 'Overdue tasks first, followed by your nearest deadlines.' : 'Find focused resources for your next interview.'}</p></div>
          {view === 'Applications' && <div className="it-inline"><button className="it-button" disabled={phase !== 'ready'} onClick={() => setImporting(true)}><Sparkles size={16} /> {demo ? 'Try email import' : 'Import email'}</button><button className="it-button primary" disabled={phase !== 'ready'} onClick={() => setForm({ application: blank, id: crypto.randomUUID(), editing: false })}><Plus size={18} /> Add application</button></div>}
        </section>}
        {notice && <p className="it-notice" role="status">{notice}</p>}
        {phase === 'loading' && <div className="it-panel it-empty" role="status">Loading your applications…</div>}
        {phase === 'error' && <div className="it-panel it-empty" role="alert">Your applications could not load. <button className="it-button" onClick={() => window.location.reload()}>Retry</button></div>}
        {phase === 'ready' && view === 'Interview prep' && <InterviewPrep rows={rows} demo={demo} />}
        {phase === 'ready' && view !== 'Interview prep' && <>
          {view === 'Overview' && <section className="it-metrics" aria-label="Application totals">
            {metrics.map(({ label, key, Icon, color }) => <div className="it-panel it-metric" key={key}>
              <span className={`it-metric-icon ${color}`}><Icon size={18} /></span>
              <strong>{summary[key]}</strong><span>{label}</span>
            </div>)}
            <div className="it-panel it-metric it-response">
              <span className="it-metric-icon purple"><ChartNoAxesCombined size={18} /></span>
              <strong>{responses.rate === null ? '—' : `${responses.rate}%`}</strong>
              <span>Response rate</span>
              <small>{responses.responded} of {responses.submitted} submitted · {responses.awaiting} awaiting</small>
            </div>
          </section>}
          <div className={view === 'Overview' ? 'it-content-grid' : ''}>
            {view !== 'Deadlines' && <section className="it-panel it-applications">
              <div className="it-panel-head"><div><h2>Applications</h2><p>{rows.length} {rows.length === 1 ? 'application' : 'applications'} tracked</p></div></div>
              <div className="it-filters">
                <label className="it-search"><Search size={17} /><span className="sr-only">Search applications</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search company or role…" type="search" /></label>
                <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value as Status | 'All')}><option value="All">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}</select>
              </div>
              {visible.length ? <div className="it-table-wrap"><table className="it-table">
                <thead><tr><th scope="col">Company & position</th><th scope="col">Status</th><th scope="col">Deadline</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{visible.map(entry => {
                  const { company, role, status, deadline } = entry.data
                  return <tr key={entry.recordId}>
                    <td><button className="it-identity" aria-label={`View timeline for ${company} — ${role}`} onClick={() => setTimelineId(entry.recordId)}><CompanyIcon company={company} /><span><strong>{company}</strong><small>{role}</small></span></button></td>
                    <td><StatusPill status={status} /></td>
                    <td className="it-table-date">{deadline ? formatDate(deadline) : '—'}</td>
                    <td><div className="it-row-actions"><button className="it-icon-button" aria-label={`Edit ${company} — ${role}`} onClick={() => edit(entry)}><Pencil size={15} /></button><button className="it-icon-button" aria-label={`Delete ${company} — ${role}`} onClick={() => { setError(''); setDeleting(entry) }}><Trash2 size={15} /></button></div></td>
                  </tr>
                })}</tbody>
              </table></div> : <div className="it-empty"><BriefcaseBusiness size={26} /><h3>{rows.length ? 'No matching applications' : 'No applications yet'}</h3><p>{rows.length ? 'Try a different search or status.' : 'Add your first role to start tracking it here.'}</p></div>}
            </section>}
            {view !== 'Applications' && <section className="it-panel it-deadlines">
              <div className="it-panel-head"><div><h2>Upcoming deadlines</h2><p>{dueSoon} due in the next 7 days</p></div><span className="it-metric-icon purple"><CalendarDays size={18} /></span></div>
              <DeadlineList rows={view === 'Overview' ? deadlines.slice(0, 5) : deadlines} onOpen={entry => setTimelineId(entry.recordId)} />
              {view === 'Overview' && deadlines.length > 0 && <button className="it-text-button" onClick={() => setView('Deadlines')}>View all deadlines <ArrowRight size={15} /></button>}
            </section>}
          </div>
        </>}
      </main>
    </div>
    {timeline && <Modal title="Application timeline" description={`${timeline.data.role} at ${timeline.data.company}`} onClose={() => setTimelineId(null)}>
      {timeline.data.nextAction && <p className="it-help"><strong>Next action</strong> · {timeline.data.nextAction}</p>}
      {timeline.data.deadline && <p className="it-help"><strong>Deadline</strong> · {formatDate(timeline.data.deadline)}</p>}
      <ol className="it-timeline" aria-label="Status history">
        {[...progressFor(timeline).events].reverse().map(({ at, status, initial }, index) =>
          <li key={`${at}-${index}`}><StatusPill status={status} /><span>{initial ? 'First recorded status' : 'Status updated'}</span>
            <time dateTime={at}>{new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></li>
        )}
      </ol>
      <div className="it-modal-footer"><button className="it-button" onClick={() => setTimelineId(null)}>Close</button><button className="it-button primary" onClick={() => { setTimelineId(null); edit(timeline) }}><Pencil size={16} /> Edit application</button></div>
    </Modal>}
    {digestOpen && <EmailDigest onClose={() => setDigestOpen(false)} onSent={() => {
      setDigestOpen(false)
      setNotice('Email accepted for delivery.')
    }} />}
    {importing && <ImportEmail demo={demo} onClose={() => setImporting(false)} onReview={(application, note) => {
      setImporting(false)
      setForm({ application, id: crypto.randomUUID(), editing: false, note })
    }} />}
    {form && <ApplicationForm key={form.id} initial={form.application} editing={form.editing} note={form.note} onClose={() => setForm(null)} onSave={async application => {
      await onChange({ type: 'save', id: form.id, mode: form.editing ? 'edit' : 'create', application })
      setNotice(form.editing ? 'Application updated.' : 'Application added.')
      setForm(null)
    }} />}
    {deleting && <Modal title="Delete application?" description={`Remove ${deleting.data.role} at ${deleting.data.company} from your tracker.`} onClose={() => setDeleting(null)} busy={deleteBusy}>
      {error && <p className="it-error" role="alert">{error}</p>}
      <div className="it-modal-footer"><button className="it-button" onClick={() => setDeleting(null)} disabled={deleteBusy}>Cancel</button><button className="it-button danger" onClick={remove} disabled={deleteBusy}>{deleteBusy ? 'Deleting…' : 'Delete application'}</button></div>
    </Modal>}
  </div>
}
