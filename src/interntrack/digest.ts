import { z } from 'zod'
import type { ActionResult } from 'deepspace/worker'
import type { InternContext } from '../actions'
import { accountRoom } from './scope'
import { admitIntegration, quotaError, verificationError, verifiedAccountEmail } from './integration-access'
import { collection, counts, deadlineQueue, entriesFrom, maxApplications, responseStats, type Entry } from './model'

const subject = 'Your NextStep application checklist'
const digestRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('preview'), token: z.uuid(), fingerprint: z.string().length(64) }),
  z.object({ type: z.literal('confirm'), token: z.uuid(), fingerprint: z.string().length(64) }),
])
const dateInput = z.object({ today: z.iso.date() }).strict()
const confirmInput = dateInput.extend({ token: z.uuid() }).strict()
const expired = { success: false, error: 'This preview expired or your checklist changed. Create a fresh preview before sending.' } as const

export type DigestPreview = { recipient: string; subject: string; text: string; token: string; today: string }

export function buildDigest(rows: Entry[], today: string) {
  const stats = counts(rows)
  const response = responseStats(rows)
  const deadlineList = deadlineQueue(rows).filter(({ data }) => (Date.parse(data.deadline) - Date.parse(today)) / 86400000 <= 14)
  const line = (text: string) => text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  const items = deadlineList.slice(0, 20).map(({ data }) => {
    const timing = data.deadline < today ? ' (overdue)' : data.deadline === today ? ' (today)' : ''
    const action = data.nextAction ? ` — ${line(data.nextAction)}` : ''
    return `[ ] ${data.deadline}${timing} — ${line(data.company)}, ${line(data.role)}${action}`
  })
  return [
    'NextStep · application summary', '',
    `Applications: ${stats.total}`,
    `Assessments: ${stats.Assessment} | Interviews: ${stats.Interview} | Offers: ${stats.Offer} | Rejections: ${stats.Rejected}`,
    `Responses: ${response.responded} of ${response.submitted} submitted | Awaiting response: ${response.awaiting}`,
    '', 'Deadline checklist · overdue and next 14 days',
    ...(items.length ? items : ['No deadlines in this window.']),
    ...(deadlineList.length > items.length ? [`See your dashboard for ${deadlineList.length - items.length} more deadlines.`] : []),
  ].join('\n')
}

type Confirmation = { token: string; fingerprint: string; expiresAt: number }

export async function updateConfirmation(storage: DurableObjectStorage, request: Request) {
  const parsed = digestRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ accepted: false }, { status: 400 })
  const { type, token, fingerprint } = parsed.data
  const key = 'digest-confirmation'
  const accepted = await storage.transaction(async tx => {
    if (type === 'preview') {
      await tx.put(key, { token, fingerprint, expiresAt: Date.now() + 5 * 60000 } satisfies Confirmation)
      return true
    }
    const pending = await tx.get<Confirmation>(key)
    if (!pending || pending.token !== token) return false
    await tx.delete(key)
    return pending.expiresAt > Date.now() && pending.fingerprint === fingerprint
  })
  return Response.json({ accepted })
}

async function confirmation(ctx: InternContext, type: 'preview' | 'confirm', token: string, recipient: string, text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ recipient, subject, text })))
  const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  const response = await accountRoom(ctx.env, ctx.userId).fetch('https://internal/interntrack/digest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, token, fingerprint }),
  })
  return response.ok && (await response.json() as { accepted: boolean }).accepted
}

async function ownDigest(ctx: InternContext, today: string) {
  const query = await ctx.tools.query(collection, { limit: maxApplications })
  if (!query.success) throw new Error('Unable to read applications')
  return buildDigest(entriesFrom(query.data.records), today)
}

export async function previewDigest(ctx: InternContext): Promise<ActionResult<DigestPreview>> {
  const input = dateInput.safeParse(ctx.params)
  if (!input.success) return { success: false, error: 'Could not prepare a preview. Refresh and try again.' }
  const recipient = await verifiedAccountEmail(ctx)
  if (!recipient) return verificationError
  const today = input.data.today
  const text = await ownDigest(ctx, today)
  const token = crypto.randomUUID()
  if (!await confirmation(ctx, 'preview', token, recipient, text)) return expired
  return { success: true, data: { recipient, subject, text, token, today } }
}

export async function sendDigest(ctx: InternContext): Promise<ActionResult<{ accepted: true }>> {
  const input = confirmInput.safeParse(ctx.params)
  if (!input.success) return expired
  const recipient = await verifiedAccountEmail(ctx)
  if (!recipient) return verificationError
  const text = await ownDigest(ctx, input.data.today)
  if (!await confirmation(ctx, 'confirm', input.data.token, recipient, text)) return expired
  if (!await admitIntegration(ctx, 'email')) return quotaError
  const failure = { success: false, error: 'The email provider did not confirm receipt of the request. Check your inbox before retrying.' } as const
  try {
    const result = await ctx.tools.integration('email/send', {
      from: `NextStep <${ctx.env.APP_NAME}@app.space>`,
      to: recipient, subject, text,
    })
    return result.success ? { success: true, data: { accepted: true } } : failure
  } catch {
    return failure
  }
}
