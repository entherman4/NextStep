import { useState } from 'react'
import { ArrowUpRight, BookOpen, Search } from 'lucide-react'
import { callAction, message } from './client'
import type { Research } from './research'
import type { Entry } from './model'

export function InterviewPrep({ rows, demo }: { rows: Entry[]; demo?: boolean }) {
  const [selected, setSelected] = useState('')
  const [research, setResearch] = useState<Research | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = rows.some(row => row.recordId === selected) ? selected : ''
  return <section className="it-panel it-tool">
    <div className="it-panel-head"><div><h2>Company research</h2><p>Find careers pages, interview guides, and candidate resources with Exa.</p></div><span className="it-metric-icon purple"><BookOpen size={18} /></span></div>
    <div className="it-tool-body">
      {demo ? <p className="it-help">Sign in and add a real application to research a company.</p> : rows.length === 0 ? <p className="it-help">Add an application before looking up interview resources.</p> :
        <form className="it-tool-search" onSubmit={async event => {
          event.preventDefault()
          if (!id) return
          setBusy(true)
          setError('')
          setResearch(null)
          try {
            setResearch(await callAction<Research>('researchCompany', { id }))
          } catch (error) {
            setError(message(error))
          } finally {
            setBusy(false)
          }
        }}>
          <label className="it-tool-label">Application
            <select className="it-input" value={id} aria-label="Application" onChange={event => { setSelected(event.target.value); setResearch(null); setError('') }} disabled={busy}>
              <option value="">Choose an application</option>
              {rows.map(row => <option key={row.recordId} value={row.recordId}>{row.data.company} · {row.data.role}</option>)}
            </select>
          </label>
          <button className="it-button primary" disabled={!id || busy}><Search size={16} />{busy ? 'Searching…' : 'Find resources'}</button>
        </form>}
      {busy && <p className="it-help" role="status">Looking up interview resources…</p>}
      {error && <p className="it-error" role="alert">{error}</p>}
      {id && research && (research.sources.length ? <div className="it-research-results">
        <h3>Sources for {research.company}</h3>
        <ul>{research.sources.map(source => <li key={source.url}>
          <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} <ArrowUpRight size={15} /></a>
          <span>{source.domain}</span>
          {source.excerpt && <p>{source.excerpt}</p>}
        </li>)}</ul>
      </div> : <p className="it-help" role="status">No relevant sources were returned for this application.</p>)}
    </div>
  </section>
}
