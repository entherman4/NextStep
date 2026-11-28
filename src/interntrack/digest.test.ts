import { describe, expect, it } from 'vitest'
import { buildDigest } from './digest'
import { blank, type Entry } from './model'

function row(company: string, deadline: string, status: Entry['data']['status'] = 'Assessment'): Entry {
  return { recordId: company, createdAt: '', updatedAt: '', data: { ...blank, company, deadline, status, role: 'Intern', nextAction: 'Reply\nwith availability' } }
}

describe('email digest', () => {
  it('reports counts and includes only active deadlines in the checklist window', () => {
    const digest = buildDigest([
      row('Soon', '2026-12-04'), row('Past', '2026-11-26'), row('Far Future', '2027-01-01'),
      row('Closed', '2026-12-01', 'Rejected'),
    ], '2026-11-27')
    expect(digest).toContain('Applications: 4')
    expect(digest).toContain('Rejections: 1')
    expect(digest.indexOf('Past')).toBeLessThan(digest.indexOf('Soon'))
    expect(digest).toContain('2026-11-26 (overdue)')
    expect(digest).toContain('Reply with availability')
    expect(digest).not.toContain('Far Future')
    expect(digest).not.toContain('Closed')
  })
})
