import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { callAction, message } from './client'
import { demoRecruitmentEmail } from './demo'
import { Modal } from './components'
import { blank, type Application } from './model'
import type { ExtractedDraft } from './extraction'

export function ImportEmail({ demo = false, onClose, onReview }: { demo?: boolean; onClose: () => void; onReview: (application: Application, note: string) => void }) {
  const [sample] = useState(() => demo ? demoRecruitmentEmail() : null)
  const [email, setEmail] = useState(sample?.email ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <Modal title="Import from email" description={demo ? 'Review a sample draft from a fictional recruitment email.' : 'OpenAI extracts a draft. You review and save it.'} onClose={onClose} busy={busy}>
    <form onSubmit={async event => {
      event.preventDefault()
      setBusy(true)
      setError('')
      try {
        const draft = sample?.draft ?? await callAction<ExtractedDraft>('extractEmail', { email })
        const data = {
          ...blank, company: draft.company ?? '', role: draft.role ?? '', requisitionId: draft.requisitionId ?? '',
          status: draft.status ?? 'Saved', deadline: draft.deadline ?? '', nextAction: draft.nextAction ?? '',
        } satisfies Application
        const deadlineNote = draft.deadlineEvidence ? `Deadline from the email: “${draft.deadlineEvidence}”` :
          'No explicit deadline was verified. The date is blank for you to review.'
        onReview(data, draft.status ? deadlineNote : `No status was verified, so the draft starts as Saved. ${deadlineNote}`)
      } catch (error) {
        setError(message(error))
        setBusy(false)
      }
    }}>
      <fieldset className="it-fields" disabled={busy}>
        <label>Recruitment email<textarea rows={8} required maxLength={12000} minLength={10} readOnly={demo} value={email} onChange={event => setEmail(event.target.value)} placeholder="Paste the email text here…" /></label>
      </fieldset>
      <p className="it-help">{demo ? 'The demo uses a prepared draft and makes no provider requests.' : 'The text goes to OpenAI through DeepSpace. Remove sensitive details you do not need to extract.'}</p>
      {error && <p className="it-error" role="alert">{error}</p>}
      <div className="it-modal-footer"><button className="it-button" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="it-button primary" disabled={busy}><Sparkles size={16} />{busy ? 'Extracting…' : demo ? 'Review sample draft' : 'Extract draft'}</button></div>
    </form>
  </Modal>
}
