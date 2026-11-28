import { localDate, updateProgress, type Entry, type Status } from './model'

export function demoEntries(): Entry[] {
  const samples: [string, string, Status, number | null, string][] = [
    ['Northstar Studio', 'Product Design Intern', 'Interview', 2, 'Prepare portfolio walkthrough'],
    ['Juniper Labs', 'Software Engineering Intern', 'Assessment', 4, 'Complete the coding assessment'],
    ['Atlas & Finch', 'Data Science Intern', 'Applied', 9, 'Follow up with recruiter'],
    ['Sora Systems', 'Platform Engineering Intern', 'Offer', null, 'Review the offer'],
    ['Bloomfield Analytics', 'Research Intern', 'Rejected', null, ''],
    ['Harbor Signal', 'Frontend Engineering Intern', 'Saved', 12, 'Tailor résumé to the role'],
  ]
  return samples.map(([company, role, status, days, nextAction], index) => {
    const d = new Date()
    if (days !== null) d.setDate(d.getDate() + days)
    const createdAt = new Date(Date.now() - (index + 1) * 86400000).toISOString()
    const firstStatus: Status = status === 'Saved' ? 'Saved' : 'Applied'
    const firstAt = new Date(Date.parse(createdAt) - 4 * 86400000).toISOString()
    const record = {
      recordId: crypto.randomUUID(), createdAt, updatedAt: createdAt,
      data: { company, role, status, deadline: days === null ? '' : localDate(d), nextAction, requisitionId: `DEMO-${100 + index}` },
    }
    const first: Entry = { ...record, data: { ...record.data, status: firstStatus }, createdAt: firstAt, updatedAt: firstAt }
    return { ...record, createdAt: firstAt, progress: updateProgress(status, createdAt, first) }
  })
}

export function demoRecruitmentEmail() {
  const date = new Date()
  date.setDate(date.getDate() + 3)
  const deadline = localDate(date)
  const deadlineEvidence = `Please complete the assessment by ${deadline}.`
  return {
    email: `Subject: Holloway Works internship assessment\n\nThanks for applying to the QA Automation Intern role, requisition HW-204. We would like to invite you to an assessment. ${deadlineEvidence}\n\nHolloway Works Recruiting`,
    draft: {
      company: 'Holloway Works', role: 'QA Automation Intern', status: 'Assessment' as const, requisitionId: 'HW-204',
      deadline, deadlineEvidence, nextAction: 'Complete the assessment',
    },
  }
}
