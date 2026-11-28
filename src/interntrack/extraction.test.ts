import { describe, expect, it } from 'vitest'
import { readExtraction, supportedDeadline } from './extraction'

const quote = 'Please submit the assessment by December 8, 2026.'
describe('recruitment extraction', () => {
  it('checks the model date against one exact evidenced deadline', () => {
    expect(supportedDeadline(quote, '2026-12-08', quote)).toBe('2026-12-08')
    expect(supportedDeadline(quote, '2026-12-09', quote)).toBeNull()
    expect(supportedDeadline('Thank you for applying.', '2026-12-08', quote)).toBeNull()
    const uk = 'The form is due 8 December 2026.'
    expect(supportedDeadline(uk, '2026-12-08', uk)).toBe('2026-12-08')
    const noDeadline = 'There is no deadline on December 8, 2026.'
    expect(supportedDeadline(noDeadline, '2026-12-08', noDeadline)).toBeNull()
  })

  it('drops unsupported dates and rejects malformed provider output', () => {
    const email = 'Your interview is scheduled for December 8, 2026.'
    const draft = { company: 'Northstar', role: 'Intern', status: 'Interview', requisitionId: null, deadline: '2026-12-08', deadlineEvidence: email, nextAction: null }
    expect(readExtraction({ choices: [{ message: { content: JSON.stringify(draft) } }] }, email)).toMatchObject({ deadline: null, deadlineEvidence: null })
    expect(readExtraction({ choices: [{ message: { content: JSON.stringify({ ...draft, status: 'surprise' }) } }] }, email)).toBeNull()
    expect(readExtraction({ choices: [] }, email)).toBeNull()
  })
})
