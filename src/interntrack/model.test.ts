import { describe, expect, it } from 'vitest'
import { applicationSchema, blank, counts, deadlineQueue, duplicates, entriesFrom, responseStats, updateProgress, type Entry } from './model'

function entry(company: string, deadline: string, status: Entry['data']['status'] = 'Applied'): Entry {
  return { recordId: company, createdAt: '', updatedAt: '', data: { ...blank, company, role: 'Intern', deadline, status } }
}

describe('application rules', () => {
  it('rejects impossible dates and accepts a missing date', () => {
    const data = { ...blank, company: 'Acme', role: 'Design Intern' }
    expect(applicationSchema.safeParse({ ...data, deadline: '2026-02-30' }).success).toBe(false)
    expect(applicationSchema.parse(data).deadline).toBe('')
  })

  it('normalizes duplicates and distinguishes separate requisitions when both are present', () => {
    const a = { ...blank, company: ' Juniper Labs ', role: 'Software Intern', requisitionId: 'REQ-1' }
    expect(duplicates(a, { ...a, company: 'JUNIPER  LABS', requisitionId: 'req-1' })).toBe(true)
    expect(duplicates(a, { ...a, requisitionId: '' })).toBe(true)
    expect(duplicates(a, { ...a, requisitionId: 'req-2' })).toBe(false)
  })

  it('records stage changes once and keeps response evidence when a stage is corrected', () => {
    const at = '2026-11-27T10:00:00.000Z'
    const initial = entriesFrom([{ ...entry('Legacy', '', 'Applied'), createdAt: at, updatedAt: at }])[0]
    const interviewed = { ...initial, data: { ...initial.data, status: 'Interview' as const }, progress: updateProgress('Interview', '2026-11-28T10:00:00.000Z', initial) }
    expect(updateProgress('Interview', at, interviewed)).toEqual(interviewed.progress)
    const corrected = { ...interviewed, data: { ...interviewed.data, status: 'Withdrawn' as const }, progress: updateProgress('Withdrawn', '2026-11-29T10:00:00.000Z', interviewed) }
    expect(corrected.progress.events.map(event => event.status)).toEqual(['Applied', 'Interview', 'Withdrawn'])
    expect(responseStats([corrected, entry('Pending', ''), entry('Saved', '', 'Saved')])).toEqual({ submitted: 2, responded: 1, awaiting: 1, rate: 50 })
  })

  it('orders active deadlines and counts current pipeline states', () => {
    const rows = [entry('Later', '2026-12-12'), entry('First', '2026-11-12', 'Assessment'), entry('Closed', '2026-10-01', 'Rejected'), entry('Offer', '', 'Offer'), entry('Interview', '', 'Interview')]
    expect(deadlineQueue(rows).map(row => row.data.company)).toEqual(['First', 'Later'])
    expect(counts(rows)).toEqual({ total: 5, Assessment: 1, Interview: 1, Offer: 1, Rejected: 1 })
  })
})
