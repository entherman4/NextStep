import { RecordRoom, type ActionResult } from 'deepspace/worker'
import type { Env } from '../../worker'
import { schemas } from '../schemas'
import { updateConfirmation } from './digest'
import { updateIntegrationCache } from './integration-cache'
import { reserveQuota } from './integration-access'
import { applicationAction, collection, duplicates, entriesFrom, maxApplications, updateProgress, type Entry } from './model'

export class AppRecordRoom extends RecordRoom<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env, schemas)
  }

  protected override get debugRoutesEnabled() { return false }

  private async records<T>(userId: string, tool: string, params: Record<string, unknown>) {
    const response = await super.fetch(new Request('https://internal/api/tools/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'X-App-Action': 'true' },
      body: JSON.stringify({ tool, params: { ...params, collection } }),
    }))
    return await response.json() as ActionResult<T>
  }

  override async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname
    if (path === '/interntrack/digest' && request.method === 'POST') return updateConfirmation(this.state.storage, request)
    if (path === '/interntrack/integration-cache' && request.method === 'POST') return updateIntegrationCache(this.state.storage, request)
    if (path === '/interntrack/quota' && request.method === 'POST') return reserveQuota(this.state.storage, request)
    if (path !== '/interntrack/change') return super.fetch(request)
    const userId = request.headers.get('X-InternTrack-Account')
    if (!userId || request.method !== 'POST') return Response.json({ success: false, error: 'Invalid request.' }, { status: 400 })
    const parsed = applicationAction.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return Response.json({ success: false, error: parsed.error.issues[0]?.message ?? 'Invalid application.' }, { status: 400 })
    const change = parsed.data

    return this.state.blockConcurrencyWhile(async () => {
      const result = await this.records<{ records: Entry[] }>(userId, 'records.query', { limit: maxApplications + 1 })
      if (!result.success) return Response.json({ success: false, error: 'Unable to access applications.' }, { status: 503 })
      const entries = entriesFrom(result.data.records)
      const match = entries.find(entry => entry.recordId === change.id)
      if (change.type === 'delete') {
        if (!match) return Response.json({ success: true, data: {} })
        const removed = await this.records(userId, 'records.delete', { recordId: change.id })
        return removed.success ? Response.json({ success: true, data: {} }) :
          Response.json({ success: false, error: 'Unable to delete this application.' }, { status: 503 })
      }
      if (change.mode === 'edit' && !match) return Response.json({ success: false, error: 'Application no longer exists.' }, { status: 404 })
      if (change.mode === 'create' && match) {
        return JSON.stringify(match.data) === JSON.stringify(change.application)
          ? Response.json({ success: true, data: { recordId: change.id } })
          : Response.json({ success: false, error: 'This save was already applied. Reopen the application to edit it.' }, { status: 409 })
      }
      if (!match && entries.length >= maxApplications) {
        return Response.json({ success: false, error: `You can track up to ${maxApplications} applications.` }, { status: 409 })
      }
      if (entries.some(entry => entry.recordId !== change.id && duplicates(entry.data, change.application))) {
        return Response.json({ success: false, error: 'An application for this company and position already exists. Check the requisition ID.' }, { status: 409 })
      }
      // The stage and its history share a single RecordRoom write. Readers
      // cannot observe a stage without its corresponding timeline event.
      const statusHistory = JSON.stringify(updateProgress(change.application.status, new Date().toISOString(), match))
      const write = await this.records(userId, match ? 'records.update' : 'records.create', {
        recordId: change.id,
        data: { ...change.application, statusHistory },
      })
      return write.success ? Response.json({ success: true, data: { recordId: change.id } }) :
        Response.json({ success: false, error: 'Unable to save this application.' }, { status: 503 })
    })
  }
}
