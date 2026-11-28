import { z } from 'zod'

export const statuses = ['Saved', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Withdrawn'] as const
export const statusSchema = z.enum(statuses)
export type Status = z.infer<typeof statusSchema>
export const applicationSchema = z.object({
  company: z.string().trim().min(1, 'Enter a company.').max(100),
  role: z.string().trim().min(1, 'Enter a position.').max(120),
  requisitionId: z.string().trim().max(80),
  status: statusSchema,
  deadline: z.union([z.literal(''), z.iso.date()]),
  nextAction: z.string().trim().max(240),
}).strict()

export type Application = z.infer<typeof applicationSchema>
const statusEvent = z.object({ status: statusSchema, at: z.iso.datetime(), initial: z.boolean() })
export const maxStatusEvents = 200
export const statusHistorySize = 16384
const progressSchema = z.object({
  events: z.array(statusEvent).min(1).max(maxStatusEvents),
  submitted: z.boolean(),
  responded: z.boolean(),
})
export type Progress = z.infer<typeof progressSchema>
export type Entry = { recordId: string; data: Application; createdAt: string; updatedAt: string; progress?: Progress }
export const maxApplications = 250
export const collection = 'applications'
export const recordId = z.uuid()
const applicationAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('save'), id: recordId, mode: z.enum(['create', 'edit']), application: applicationSchema }),
  z.object({ type: z.literal('delete'), id: recordId }),
])
export { applicationAction }
export type ApplicationAction = z.infer<typeof applicationAction>

export const blank: Application = { company: '', role: '', requisitionId: '', status: 'Applied', deadline: '', nextAction: '' }

export function normalized(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

export function duplicates(a: Application, b: Application) {
  return normalized(a.company) === normalized(b.company) &&
    normalized(a.role) === normalized(b.role) &&
    (!a.requisitionId || !b.requisitionId || normalized(a.requisitionId) === normalized(b.requisitionId))
}

const storedApplication = applicationSchema.extend({
  requisitionId: applicationSchema.shape.requisitionId.nullish().transform(value => value ?? ''),
  deadline: applicationSchema.shape.deadline.nullish().transform(value => value ?? ''),
  nextAction: applicationSchema.shape.nextAction.nullish().transform(value => value ?? ''),
  statusHistory: z.string().max(statusHistorySize).nullish(),
}).strip()

function responseStatus(status: Status) {
  return status === 'Assessment' || status === 'Interview' || status === 'Offer' || status === 'Rejected'
}

export function progressFor(entry: Entry): Progress {
  return entry.progress ?? {
    events: [{ status: entry.data.status, at: entry.updatedAt || entry.createdAt, initial: true }],
    submitted: entry.data.status === 'Applied' || responseStatus(entry.data.status),
    responded: responseStatus(entry.data.status),
  }
}

export function updateProgress(status: Status, at: string, previous?: Entry): Progress {
  const progress = previous ? progressFor(previous) : undefined
  const responded = Boolean(progress?.responded || responseStatus(status))
  if (previous?.data.status === status && progress) return progress
  return {
    events: [...(progress?.events ?? []), { status, at, initial: !previous }].slice(-maxStatusEvents),
    submitted: Boolean(progress?.submitted || status === 'Applied' || responded),
    responded,
  }
}

export function responseStats(rows: Entry[]) {
  const submitted = rows.filter(entry => progressFor(entry).submitted).length
  const responded = rows.filter(entry => progressFor(entry).responded).length
  const awaiting = rows.filter(entry => {
    const { submitted, responded } = progressFor(entry)
    return submitted && !responded && entry.data.status !== 'Withdrawn'
  }).length
  return { submitted, responded, awaiting, rate: submitted ? Math.round(100 * responded / submitted) : null }
}

export function entriesFrom(rows: (Omit<Entry, 'data'> & { data: unknown })[]): Entry[] {
  return rows.map(({ recordId, data, createdAt, updatedAt }) => {
    const { statusHistory, ...application } = storedApplication.parse(data)
    const entry = { recordId, data: application, createdAt, updatedAt }
    return { ...entry, progress: statusHistory ? progressSchema.parse(JSON.parse(statusHistory)) : progressFor(entry) }
  })
}

export function localDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function deadlineQueue(rows: Entry[]) {
  return rows.filter(({ data }) => data.deadline && !['Offer', 'Rejected', 'Withdrawn'].includes(data.status))
    .sort((a, b) => a.data.deadline.localeCompare(b.data.deadline) || a.data.company.localeCompare(b.data.company) ||
      a.data.role.localeCompare(b.data.role) || a.recordId.localeCompare(b.recordId))
}

export function counts(rows: Entry[]) {
  return {
    total: rows.length,
    Assessment: rows.filter(row => row.data.status === 'Assessment').length,
    Interview: rows.filter(row => row.data.status === 'Interview').length,
    Offer: rows.filter(row => row.data.status === 'Offer').length,
    Rejected: rows.filter(row => row.data.status === 'Rejected').length,
  }
}

export function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
}
