import { useState } from 'react'
import { Mail } from 'lucide-react'
import { callAction, message } from './client'
import { Modal } from './components'
import type { DigestPreview } from './digest'
import { localDate } from './model'

export function EmailDigest({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [preview, setPreview] = useState<DigestPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function act() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!preview) {
        setPreview(await callAction<DigestPreview>('previewDigest', { today: localDate() }))
      } else {
        await callAction('sendDigest', { token: preview.token, today: preview.today })
        onSent()
      }
    } catch (error) {
      setError(message(error))
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }
  return <Modal title="Email my checklist" description="Send a summary and deadline checklist to your verified account email." onClose={onClose} busy={busy}>
    {preview && <div className="it-digest">
      <p><strong>To:</strong> {preview.recipient}</p>
      <p><strong>Subject:</strong> {preview.subject}</p>
      <pre aria-label="Message preview" tabIndex={0}>{preview.text}</pre>
    </div>}
    {error && <p className="it-error" role="alert">{error}</p>}
    <div className="it-modal-footer">
      <button className="it-button" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="it-button primary" onClick={act} disabled={busy}><Mail size={16} />
        {preview ? (busy ? 'Sending…' : 'Confirm and send') : (busy ? 'Preparing…' : 'Review email')}
      </button>
    </div>
  </Modal>
}
