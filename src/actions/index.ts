import type { ActionContext, ActionResult } from 'deepspace/worker'
import type { Env } from '../../worker'
import { accountRoom } from '../interntrack/scope'
import { previewDigest, sendDigest } from '../interntrack/digest'
import { researchCompany } from '../interntrack/research'
import { extractEmail } from '../interntrack/extraction'
import { applicationAction } from '../interntrack/model'

export type InternContext = ActionContext<Env> & { request: Request }
type InternAction = (ctx: InternContext) => Promise<ActionResult<unknown>>

export const actions: Record<string, InternAction> = {
  extractEmail,
  researchCompany,
  previewDigest,
  sendDigest,
  async changeApplication({ params, userId, env }) {
    const parsed = applicationAction.safeParse(params)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid application.' }
    const response = await accountRoom(env, userId).fetch('https://internal/interntrack/change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-InternTrack-Account': userId },
      body: JSON.stringify(parsed.data),
    })
    return response.json() as Promise<ActionResult<unknown>>
  },
}
