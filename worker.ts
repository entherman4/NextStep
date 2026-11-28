import { Hono } from 'hono'
import { authenticatedRoomRequest, verifyJwt, workerErrorHandler, type DOBindings, type DOManifest } from 'deepspace/worker'
import { AppRecordRoom } from './src/interntrack/account-room'
import { accountRoom } from './src/interntrack/scope'
import { registerActionRoutes } from './src/server/action-routes'
import { registerAuthRoutes, registerStaticRoutes, resolveAuth } from './src/server/http-routes'

export { AppRecordRoom }
export const __DO_MANIFEST__ = [
  { binding: 'RECORD_ROOMS', className: 'AppRecordRoom', sqlite: true },
] as const satisfies DOManifest

export interface Env extends DOBindings<typeof __DO_MANIFEST__> {
  ASSETS: Fetcher
  PLATFORM_WORKER?: Fetcher
  PLATFORM_WORKER_URL?: string
  APP_IDENTITY_TOKEN?: string
  API_WORKER?: Fetcher
  API_WORKER_URL?: string
  AUTH_JWT_PUBLIC_KEY: string
  AUTH_JWT_ISSUER: string
  AUTH_WORKER_URL: string
  NATIVE_AUTH_REDIRECT_URIS?: string
  APP_NAME: string
  DEEPSPACE_APP_ID: string
  OWNER_USER_ID: string
  APP_OWNER_JWT: string
  ALLOW_DEBUG_ROUTES?: string
}

export type AppContext = { Bindings: Env }

const app = new Hono<AppContext>()
registerAuthRoutes(app)
registerActionRoutes(app, resolveAuth)

app.get('/ws/account', async c => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return c.notFound()
  const origin = c.req.header('Origin')
  if (origin && origin !== new URL(c.req.url).origin) return c.text('Forbidden', 403)
  const { result } = await verifyJwt(
    { publicKey: c.env.AUTH_JWT_PUBLIC_KEY, issuer: c.env.AUTH_JWT_ISSUER },
    c.req.query('token'),
  )
  if (!result) return c.text('Sign in required', 401)
  return accountRoom(c.env, result.userId).fetch(authenticatedRoomRequest(c.req.raw, result))
})

registerStaticRoutes(app)
app.onError(workerErrorHandler('error'))
export default app
