import { authWorkerFetch } from 'deepspace/worker'
import { z } from 'zod'
import type { InternContext } from '../actions'
import { accountRoom } from './scope'

export const providerKind = z.enum(['extract', 'search', 'email'])
export type ProviderKind = z.infer<typeof providerKind>
const limits: Record<ProviderKind, { user: number; global: number }> = {
  extract: { user: 12, global: 150 },
  search: { user: 20, global: 150 },
  email: { user: 3, global: 40 },
}
const quotaRequest = z.object({ kind: providerKind, scope: z.enum(['user', 'global']) })
const session = z.object({ user: z.object({ id: z.string(), emailVerified: z.literal(true), email: z.email().max(254) }) })

export async function verifiedAccountEmail({ request, env, userId }: InternContext) {
  const cookie = request.headers.get('Cookie')
  if (!cookie) return null
  const response = await authWorkerFetch(env, '/api/auth/get-session?disableCookieCache=true', {
    headers: { Cookie: cookie }, signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) return null
  const result = session.safeParse(await response.json().catch(() => null))
  return result.success && result.data.user.id === userId ? result.data.user.email : null
}

export async function reserveQuota(storage: DurableObjectStorage, request: Request) {
  const parsed = quotaRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ allowed: false }, { status: 400 })
  const { kind, scope } = parsed.data
  const day = new Date().toISOString().slice(0, 10)
  const allowed = await storage.transaction(async tx => {
    const key = `quota:${kind}`
    const previous = await tx.get<{ day: string; count: number }>(key)
    const count = previous?.day === day ? previous.count : 0
    if (count >= limits[kind][scope]) return false
    await tx.put(key, { day, count: count + 1 })
    return true
  })
  return Response.json({ allowed })
}

export async function admitIntegration({ env, userId }: InternContext, kind: ProviderKind) {
  const personal = accountRoom(env, userId)
  const app = env.RECORD_ROOMS.getByName('interntrack:integration-budget')
  for (const [scope, room] of [['user', personal], ['global', app]] as const) {
    const response = await room.fetch('https://internal/interntrack/quota', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, scope }),
    })
    if (!response.ok) return false
    const data = await response.json() as { allowed: boolean }
    if (!data.allowed) return false
  }
  return true
}

export const verificationError = { success: false, error: 'Sign in with a verified email address to use this feature.' } as const
export const quotaError = { success: false, error: 'The daily limit for this feature has been reached. Try again tomorrow.' } as const
