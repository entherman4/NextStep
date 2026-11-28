import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { applicationSchema, formatDate, localDate, statuses, type Application, type Entry } from './model'
import { message } from './client'

export function Brand() {
  return <Link className="it-brand" to="/" aria-label="NextStep home"><span><ArrowUpRight size={21} strokeWidth={2.4} /></span><strong>Next<b>Step</b></strong></Link>
}

export function StatusPill({ status }: { status: Application['status'] }) {
  return <span className={`it-pill status-${status.toLowerCase()}`}><i />{status}</span>
}

export function CompanyIcon({ company }: { company: string }) {
  const color = Array.from(company).reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 5
  const letters = company.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()
  return <span className={`it-company-icon color-${color}`} aria-hidden="true">{letters || '•'}</span>
}

export function DeadlineList({ rows, onOpen }: { rows: Entry[]; onOpen: (entry: Entry) => void }) {
  if (!rows.length) return <div className="it-tiny-empty"><CalendarDays size={23} /><p>Nothing due right now.</p></div>
  const today = localDate()
  return <ul className="it-deadline-list">{rows.map(entry => {
    const { deadline, company, role, nextAction } = entry.data
    const days = Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000)
    const urgent = days <= 2
    const label = days < 0 ? 'Overdue' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === 2 ? 'High priority · in 2 days' : `In ${days} days`
    return <li key={entry.recordId}>
      <button type="button" onClick={() => onOpen(entry)} className="it-deadline-row">
        <span className={`it-date-tile ${urgent ? 'urgent' : ''}`}>{formatDate(deadline).split(' ').map(part => <span key={part}>{part}</span>)}</span>
        <span className="it-deadline-copy"><strong>{company}</strong><span>{nextAction || role}</span><span className={urgent ? 'urgent-text' : ''}>{label}</span></span>
        <ArrowUpRight size={15} />
      </button>
    </li>
  })}</ul>
}

export function Modal({ title, description, children, onClose, busy = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="it-modal" aria-labelledby="it-dialog-title" onCancel={event => {
    event.preventDefault()
    if (!busy) onClose()
  }}>
    <div className="it-modal-head"><div><h2 id="it-dialog-title">{title}</h2>{description && <p>{description}</p>}</div><button type="button" className="it-icon-button" onClick={onClose} disabled={busy} aria-label="Close dialog"><X size={20} /></button></div>
    {children}
  </dialog>
}

export function ApplicationForm({ initial, editing, note, onClose, onSave }: {
  initial: Application
  editing: boolean
  note?: string
  onClose: () => void
  onSave: (data: Application) => Promise<void>
}) {
  const [values, setValues] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const change = <K extends keyof Application>(key: K, value: Application[K]) => setValues(prev => ({ ...prev, [key]: value }))
  async function save(event: FormEvent) {
    event.preventDefault()
    const validation = applicationSchema.safeParse(values)
    if (!validation.success) {
      setError(validation.error.issues[0].message)
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(validation.data)
    } catch (error) {
      setError(message(error))
      setBusy(false)
    }
  }
  return <Modal title={editing ? 'Edit application' : 'New application'} description={note ?? (editing ? undefined : 'Fill in what you know. You can add details later.')} onClose={onClose} busy={busy}>
    <form onSubmit={save}>
      <fieldset disabled={busy} className="it-fields">
        <label>Company<input required maxLength={100} value={values.company} onChange={e => change('company', e.target.value)} placeholder="e.g. Northstar Studio" /></label>
        <label>Position<input required maxLength={120} value={values.role} onChange={e => change('role', e.target.value)} placeholder="e.g. Product Design Intern" /></label>
        <div className="it-form-grid">
          <label>Status<select aria-label="Status" value={values.status} onChange={e => change('status', e.target.value as Application['status'])}>{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
          <label>Deadline <small>(optional)</small><input type="date" value={values.deadline} onChange={e => change('deadline', e.target.value)} /></label>
        </div>
        <label>Requisition ID <small>(optional)</small><input maxLength={80} value={values.requisitionId} onChange={e => change('requisitionId', e.target.value)} /></label>
        <label>Next action <small>(optional)</small><textarea rows={2} maxLength={240} value={values.nextAction} onChange={e => change('nextAction', e.target.value)} placeholder="e.g. Practice my portfolio walkthrough" /></label>
      </fieldset>
      {error && <p className="it-error" role="alert">{error}</p>}
      <div className="it-modal-footer"><button className="it-button" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="it-button primary" disabled={busy}>{busy ? 'Saving…' : 'Save application'}</button></div>
    </form>
  </Modal>
}
