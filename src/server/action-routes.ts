/**
 * Authenticated server actions and the tools they use to reach app records
 * and integrations.
 *
 * Trust model — read before adding an action:
 *
 * This worker is the only authorization boundary. `resolveAuth` establishes
 * *who* is calling; everything after it runs with that identity and no further
 * checks. The tools handed to an action (`createActionTools`) reach the record
 * room with `X-App-Action: 'true'`, which turns **per-record RBAC off**: the
 * `userId` they carry is the identity they act *as*, not a permission the room
 * enforces. `tools.query`/`tools.update`/`tools.remove`/`tools.deleteWhere`
 * will therefore read and write any collection, including other users' rows.
 *
 * So an action that takes a record id from `params` and passes it to `tools.*`
 * has authorized nothing. Check ownership yourself — load the record and
 * compare it against `userId` before writing (`chat-history.ts`'s `getChat` is
 * the SDK's worked example) — or the action is an open door with a login page
 * in front of it.
 *
 * `tools.deleteWhere(collection, where, limit?)` is the batch delete behind
 * cascades: it removes at most `limit` matching records (default 100, max 500)
 * and answers `{ deleted }`, so a drain loop repeats the same call until
 * `deleted` is below the limit. `where` must be non-empty and every key must
 * name a real field, so it can never truncate a collection by accident — but
 * with RBAC off it does not care who owns the rows, so scope `where` to the
 * caller yourself.
 */

import type { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { accountRoom } from '../interntrack/scope.js'
import {
  apiWorkerFetch,
  lookupOwn,
  normalizeApiError,
  splitIntegrationEndpoint,
} from 'deepspace/worker'
import type { ActionResult, ActionTools, VerifyResult } from 'deepspace/worker'
import { actions } from '../actions/index.js'
import { integrations } from '../integrations.js'
import type { AppContext, Env } from '../../worker.js'

type ResolveAuth = (req: Request, env: Env) => Promise<VerifyResult | null>

export function registerActionRoutes(app: Hono<AppContext>, resolveAuth: ResolveAuth): void {
  app.use('/api/actions/*', bodyLimit({ maxSize: 65536, onError: c => c.json({ success: false, error: 'Request too large.' }, 413) }))
  app.post('/api/actions/:name', async (c) => {
    c.header('Cache-Control', 'no-store')
    const origin = c.req.header('Origin')
    if (origin && origin !== new URL(c.req.url).origin) return c.json({ success: false, error: 'Open NextStep to continue.' }, 403)
    const auth = await resolveAuth(c.req.raw, c.env)
    if (!auth) return c.json({ error: 'Unauthorized' }, 401)
    // `resolveAuth` may accept a cookie session, which carries no bearer token
    // — and `VerifyResult` exposes the claims, not the raw JWT. Actions need
    // the token itself (user-billed integrations forward it), so a call
    // without one is refused as an auth failure, next to the check above,
    // rather than crashing on a missing header further down.
    const authHeader = c.req.header('Authorization') ?? ''
    const callerJwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
    if (!callerJwt) return c.json({ error: 'Unauthorized' }, 401)
    // The name is a decoded path segment, so it is quoted, never interpolated raw.
    const name = c.req.param('name')
    // Own keys only: `actions[name]` also finds `constructor` (Object), which
    // returns the handler argument, env secrets included, as the response.
    const action = lookupOwn(actions, name)
    if (!action) return c.json({ error: 'Action not found' }, 404)
    const params = await c.req.json<Record<string, unknown>>().catch(() => null)
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
      return c.json({ success: false, error: 'Invalid request.' }, 400)
    }
    const tools = createActionTools(c.env, auth.userId)
    try {
      return c.json(await action({ userId: auth.userId, params, tools, env: c.env, callerJwt, request: c.req.raw }))
    } catch {
      // Upstream errors can contain provider payloads. Keep them out of logs and the client.
      return c.json({ success: false, error: 'That action is temporarily unavailable. Try again.' }, 503)
    }
  })
}

function createActionTools(env: Env, userId: string): ActionTools {
  const stub = accountRoom(env, userId)

  // The DO returns ActionResult<unknown>; callers below supply the precise
  // operation result type fixed by the SDK tools-api wire contract.
  async function execTool<TData>(
    tool: string,
    params: Record<string, unknown>,
  ): Promise<ActionResult<TData>> {
    const res = await stub.fetch(
      new Request('https://internal/api/tools/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': userId,
          'X-App-Action': 'true',
        },
        body: JSON.stringify({ tool, params }),
      }),
    )
    return res.json() as Promise<ActionResult<TData>>
  }

  async function callIntegration<T>(endpoint: string, data?: unknown): Promise<ActionResult<T>> {
    // "name/endpoint", both plain identifiers: anything else could reach
    // another api-worker route carrying the owner's token.
    const target = splitIntegrationEndpoint(endpoint)
    if (!target) {
      return {
        success: false,
        code: 'invalid_integration_endpoint',
        error: `Integration endpoint ${JSON.stringify(endpoint)} must be "<integration>/<endpoint>"`,
      }
    }
    const config = lookupOwn(integrations, target.name)
    if (!config || !env.APP_OWNER_JWT) return { success: false, error: 'Integration is unavailable.' }
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.APP_OWNER_JWT}`,
    }
    const res = await apiWorkerFetch(env, target.path, {
      method: 'POST',
      headers,
      body: JSON.stringify(data ?? {}),
      signal: AbortSignal.timeout(25000),
    })
    const payload = (await res.json()) as Record<string, unknown>
    if (!res.ok || payload.success === false) {
      return { success: false, ...normalizeApiError(res.status, payload) }
    }
    return payload as ActionResult<T>
  }

  return {
    create: (collection, data, recordId) =>
      execTool('records.create', { collection, data, recordId }),
    update: (collection, recordId, data) =>
      execTool('records.update', { collection, recordId, data }),
    remove: (collection, recordId) => execTool('records.delete', { collection, recordId }),
    deleteWhere: (collection, where, limit) =>
      execTool('records.deleteWhere', { collection, where, limit }),
    get: (collection, recordId) => execTool('records.get', { collection, recordId }),
    query: (collection, options) => execTool('records.query', { collection, ...options }),
    integration: callIntegration,
    registerUser: (options) => execTool('users.register', { ...options }),
  }
}
