import type { ActionResult } from 'deepspace/worker'
import { z } from 'zod'
import type { InternContext } from '../actions'
import { admitIntegration, quotaError } from './integration-access'
import { accountRoom } from './scope'

const kindSchema = z.enum(['extract', 'search'])
type Kind = z.infer<typeof kindSchema>
const lifetime: Record<Kind, number> = { extract: 10 * 60_000, search: 60 * 60_000 }
const command = z.object({
  kind: kindSchema,
  key: z.string().regex(/^[a-f0-9]{64}$/),
  lease: z.uuid(),
}).extend({
  operation: z.enum(['claim', 'finish']),
  value: z.unknown().optional(),
})

type Cached = { key: string; expires: number } & (
  { state: 'running'; lease: string } | { state: 'ready'; value: unknown }
)
type Outcome = { state: 'claimed' | 'busy' | 'finished' } | { state: 'hit'; value: unknown }

export async function updateIntegrationCache(storage: DurableObjectStorage, request: Request) {
  const parsed = command.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid cache operation' }, { status: 400 })
  const { kind, key, lease, operation, value } = parsed.data
  const bucket = `integration-cache:${kind}`
  const outcome = await storage.transaction<Outcome>(async tx => {
    const now = Date.now()
    const items = (await tx.get<Cached[]>(bucket) ?? []).filter(item => item.expires > now)
    const match = items.find(item => item.key === key)
    if (operation === 'claim') {
      if (match?.state === 'ready') return { state: 'hit', value: match.value }
      if (match || items.filter(item => item.state === 'running').length >= 20) return { state: 'busy' }
      items.push({ key, state: 'running', lease, expires: now + 40_000 })
      await tx.put(bucket, items)
      return { state: 'claimed' }
    }
    if (match?.state !== 'running' || match.lease !== lease) return { state: 'finished' }
    const other = items.filter(item => item.key !== key)
    const cached = other.filter(item => item.state === 'ready').slice(value === undefined ? -5 : -4)
    if (value !== undefined && new TextEncoder().encode(JSON.stringify(value)).length <= 18_000) {
      cached.push({ key, state: 'ready', value, expires: now + lifetime[kind] })
    }
    await tx.put(bucket, [...other.filter(item => item.state === 'running'), ...cached])
    return { state: 'finished' }
  })
  return Response.json(outcome)
}

export async function reuseIntegrationResult<T>(
  ctx: InternContext, kind: Kind, source: string, invoke: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  const lease = crypto.randomUUID()
  const room = accountRoom(ctx.env, ctx.userId)
  async function call(operation: 'claim' | 'finish', value?: T) {
    const response = await room.fetch('https://internal/interntrack/integration-cache', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, key, lease, operation, value }),
    })
    if (!response.ok) throw new Error('Integration cache unavailable')
    return await response.json() as Outcome
  }
  const claim = await call('claim')
  if (claim.state === 'hit') return { success: true, data: claim.value as T }
  if (claim.state !== 'claimed') return { success: false, error: 'This request is already in progress. Try again in a moment.' }
  let result: ActionResult<T> | undefined
  try {
    result = await admitIntegration(ctx, kind) ? await invoke() : quotaError
    return result
  } finally {
    // The expired lease allows recovery if the Worker exits during the call.
    await call('finish', result?.success ? result.data : undefined).catch(() => undefined)
  }
}
