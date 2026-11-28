import { z } from 'zod'
import type { ActionResult } from 'deepspace/worker'
import type { InternContext } from '../actions'
import { collection, recordId } from './model'
import { reuseIntegrationResult } from './integration-cache'
import { verificationError, verifiedAccountEmail } from './integration-access'

const exaEnvelope = z.object({ results: z.array(z.unknown()).max(100) })
const exaItem = z.object({ title: z.string().trim().min(1), url: z.string().max(2000), text: z.unknown().optional() })
const subject = z.object({ company: z.string().min(1).max(100), role: z.string().min(1).max(120) })
export type ResearchSource = { title: string; url: string; domain: string; excerpt: string }
export type Research = { company: string; sources: ResearchSource[] }

export function readSources(response: unknown): ResearchSource[] | null {
  const values = exaEnvelope.safeParse(response)
  if (!values.success) return null
  const sources = new Map<string, ResearchSource>()
  for (const value of values.data.results) {
    const result = exaItem.safeParse(value)
    if (!result.success) continue
    const { title, url, text } = result.data
    try {
      const link = new URL(url)
      if (!['https:', 'http:'].includes(link.protocol) || link.username || link.password || !link.hostname.includes('.')) continue
      link.hash = ''
      if (sources.has(link.href)) continue
      sources.set(link.href, {
        title: title.slice(0, 180), url: link.href, domain: link.hostname,
        excerpt: typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 260) : '',
      })
      if (sources.size === 6) break
    } catch {
      continue
    }
  }
  return Array.from(sources.values())
}

export async function researchCompany(ctx: InternContext): Promise<ActionResult<Research>> {
  const input = z.object({ id: recordId }).strict().safeParse(ctx.params)
  if (!input.success) return { success: false, error: 'Choose an application to research.' }
  const row = await ctx.tools.get(collection, input.data.id)
  const application = row.success ? subject.safeParse(row.data.record.data) : null
  if (!application?.success) return { success: false, error: 'Application no longer exists.' }
  if (!await verifiedAccountEmail(ctx)) return verificationError
  const { company, role } = application.data
  const searchable = (value: string) => value.replace(/[\x00-\x1f\x7f"]/g, ' ').replace(/\s+/g, ' ').trim()
  const query = `"${searchable(company)}" ${searchable(role)} internship interview preparation, official careers, candidate interview guide`
  return reuseIntegrationResult<Research>(ctx, 'search', `v1:${JSON.stringify({ company, query })}`, async () => {
    const result = await ctx.tools.integration('exa/search', {
      query, numResults: 6, type: 'auto', contents: { text: { maxCharacters: 420 } },
    })
    if (!result.success) return { success: false, error: 'Exa could not find resources right now. Try again later.' }
    const sources = readSources(result.data)
    return sources ? { success: true, data: { company, sources } } : { success: false, error: 'The search response could not be read. Try again later.' }
  })
}
