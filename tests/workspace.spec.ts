import { randomUUID } from 'node:crypto'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

async function signIn(context: BrowserContext, origin: string, account: string) {
  await context.addCookies([{ name: 'interntrack_fixture', value: account, url: origin }])
}
async function sessionToken(page: Page) {
  return (await (await page.request.post('/api/auth/token')).json()).token as string
}

test('fictional dashboard works without an account on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Try the demo' }).click()
  await expect(page.getByText('Fictional demo')).toBeVisible()
  await expect(page.getByRole('table')).toContainText('Northstar Studio')
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('Assessment')
  await expect(page.getByRole('table')).toContainText('Juniper Labs')
  await expect(page.getByRole('table')).not.toContainText('Northstar Studio')
  await page.getByRole('combobox', { name: 'Filter by status' }).selectOption('All')
  await page.getByRole('button', { name: 'Try email import' }).click()
  await page.getByRole('button', { name: 'Review sample draft' }).click()
  await expect(page.getByRole('dialog').getByLabel('Company', { exact: true })).toHaveValue('Holloway Works')
  await page.getByRole('button', { name: 'Save application' }).click()
  await expect(page.getByRole('table')).toContainText('Holloway Works')
  await page.getByRole('button', { name: 'Deadlines', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Upcoming deadlines' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('signed-in CRUD survives reload and stays isolated between accounts', async ({ page, browser, baseURL }) => {
  const origin = baseURL!
  const bobContext = await browser.newContext()
  const secondAliceContext = await browser.newContext()
  try {
    await page.goto('/home')
    await expect(page.getByRole('heading', { name: 'Sign in to your workspace' })).toBeVisible()
    await signIn(page.context(), origin, 'alice')
    await page.reload()
    await page.getByRole('button', { name: 'Add application' }).click()
    const company = `Private Studio ${randomUUID().slice(0, 6)}`
    const form = page.getByRole('dialog')
    await form.getByLabel('Company', { exact: true }).fill(company)
    await form.getByLabel('Position', { exact: true }).fill('Research Intern')
    await form.getByLabel('Deadline').fill('2026-12-08')
    await form.getByRole('button', { name: 'Save application' }).click()
    await expect(page.getByRole('table')).toContainText(company)
    await page.reload()
    await expect(page.getByRole('table')).toContainText(company)
    await page.getByRole('button', { name: `Edit ${company} — Research Intern` }).click()
    await form.getByLabel('Status', { exact: true }).selectOption('Interview')
    await form.getByRole('button', { name: 'Save application' }).click()
    await expect(page.getByRole('row').filter({ hasText: company })).toContainText('Interview')
    await signIn(secondAliceContext, origin, 'alice')
    const secondAlice = await secondAliceContext.newPage()
    await secondAlice.goto(`${origin}/home`)
    await expect(secondAlice.getByRole('row').filter({ hasText: company })).toContainText('Interview')
    await expect(secondAlice.getByRole('region', { name: 'Application totals' })).toContainText('100%')
    await secondAlice.getByRole('button', { name: `View timeline for ${company} — Research Intern` }).click()
    const history = secondAlice.getByRole('list', { name: 'Status history' })
    await expect(history.getByRole('listitem')).toHaveCount(2)
    await expect(history.getByRole('listitem').first()).toContainText('Interview')
    await expect(history.getByRole('listitem').last()).toContainText('Applied')
    await secondAlice.getByRole('button', { name: 'Close', exact: true }).click()
    await signIn(bobContext, origin, 'bob')
    const bob = await bobContext.newPage()
    await bob.goto(`${origin}/home`)
    await expect(bob.getByText('No applications yet')).toBeVisible()
    await expect(bob.getByText(company)).toHaveCount(0)
    await page.getByRole('searchbox').fill('nothing matches this')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await page.getByRole('searchbox').clear()
    await page.getByRole('button', { name: `Delete ${company} — Research Intern` }).click()
    await form.getByRole('button', { name: 'Delete application' }).click()
    await expect(page.getByRole('row').filter({ hasText: company })).toHaveCount(0)
    await expect(secondAlice.getByRole('row').filter({ hasText: company })).toHaveCount(0)
  } finally {
    await Promise.all([bobContext.close(), secondAliceContext.close()])
  }
})

test('server serializes duplicate writes and denies editing another account record', async ({ page, browser, baseURL }) => {
  const origin = baseURL!
  await signIn(page.context(), origin, 'alice')
  const bobContext = await browser.newContext()
  try {
    await signIn(bobContext, origin, 'bob')
    const aliceJwt = await sessionToken(page)
    const bobJwt = (await (await bobContext.request.post(`${origin}/api/auth/token`)).json()).token
    const id = randomUUID()
    const primary = { company: `Race ${id}`, role: 'Design Intern', status: 'Applied', deadline: '', requisitionId: 'A', nextAction: '' }
    const change = (jwt: string, data: unknown) => page.request.post('/api/actions/changeApplication', { headers: { Authorization: `Bearer ${jwt}` }, data })
    const create = { type: 'save', id, mode: 'create', application: primary }
    expect((await page.request.post('/api/actions/changeApplication', { data: create })).status()).toBe(401)
    const race = await Promise.all([create, { ...create, id: randomUUID(), application: { ...primary, company: primary.company.toUpperCase(), requisitionId: 'a' } }]
      .map(async body => (await change(aliceJwt, body)).json()))
    expect(race.filter(result => result.success)).toHaveLength(1)
    expect(race.filter(result => /already exists/i.test(result.error))).toHaveLength(1)
    const winner = race.find(result => result.success).data.recordId
    expect(await (await change(bobJwt, { ...create, id: winner, mode: 'edit' })).json()).toMatchObject({ success: false, error: 'Application no longer exists.' })
    expect(await (await change(aliceJwt, { ...create, id: randomUUID(), application: { ...primary, requisitionId: 'B' } })).json()).toMatchObject({ success: true })
  } finally {
    await bobContext.close()
  }
})

test('email extraction leaves an unsupported date blank and saves only after review', async ({ page, baseURL }) => {
  await signIn(page.context(), baseURL!, 'alice')
  await page.goto('/home')
  await page.getByRole('button', { name: 'Import email' }).click()
  const importDialog = page.getByRole('dialog')
  await importDialog.getByLabel('Recruitment email').fill('Thank you for applying to Birch Robotics. We will let you know the next step soon.')
  await importDialog.getByRole('button', { name: 'Extract draft' }).click()
  const form = page.getByRole('dialog', { name: 'New application' })
  await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Birch Robotics')
  await expect(form.getByLabel('Deadline')).toHaveValue('')
  await expect(page.getByRole('row').filter({ hasText: 'Birch Robotics' })).toHaveCount(0)
  await form.getByLabel('Company', { exact: true }).fill('Birch Robotics Reviewed')
  await form.getByRole('button', { name: 'Save application' }).click()
  await expect(page.getByRole('table')).toContainText('Birch Robotics Reviewed')
})

test('research loads reviewed links for a selected application', async ({ page, baseURL }) => {
  await signIn(page.context(), baseURL!, 'alice')
  const token = await sessionToken(page)
  const id = randomUUID()
  const headers = { Authorization: `Bearer ${token}` }
  expect(await (await page.request.post('/api/actions/changeApplication', { headers, data: {
    type: 'save', mode: 'create', id,
    application: { company: 'Copper Finch', role: 'Design Intern', status: 'Interview', deadline: '', requisitionId: '', nextAction: '' },
  } })).json()).toMatchObject({ success: true })
  await page.goto('/home')
  await page.getByRole('button', { name: 'Interview prep', exact: true }).click()
  await page.getByRole('combobox', { name: 'Application', exact: true }).selectOption(id)
  const calls = () => fetch(`${process.env.INTERNTRACK_TEST_FIXTURE_ORIGIN}/__fixture/calls`).then(response => response.json())
  const before = (await calls()).exa
  await page.getByRole('button', { name: 'Find resources' }).click()
  const source = page.getByRole('link', { name: 'Copper Finch interview guide' })
  await expect(source).toHaveAttribute('href', 'https://copperfinch.example/careers/interviews')
  await expect(source).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByText('Unsafe URL')).toHaveCount(0)
  expect(await (await page.request.post('/api/actions/researchCompany', { headers, data: { id } })).json())
    .toMatchObject({ success: true, data: { company: 'Copper Finch' } })
  expect((await calls()).exa).toBe(before + 1)
  expect((await page.request.post('/api/integrations/exa/search', { headers, data: { query: 'raw' } })).status()).toBe(404)
})

test('the checklist previews before sending exclusively to the verified account', async ({ page, baseURL }) => {
  await signIn(page.context(), baseURL!, 'alice')
  await page.goto('/home')
  const sent = () => fetch(`${process.env.INTERNTRACK_TEST_FIXTURE_ORIGIN}/__fixture/deliveries`).then(response => response.json())
  const initial = (await sent()).length
  await page.getByRole('button', { name: 'Email checklist' }).click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('button', { name: 'Review email' }).click()
  await expect(modal.getByText('alice@example.test')).toBeVisible()
  const preview = await modal.getByLabel('Message preview').textContent()
  expect(preview).toContain('Deadline checklist')
  expect((await sent()).length).toBe(initial)
  await modal.getByRole('button', { name: 'Confirm and send' }).click()
  await expect(page.getByText('Email accepted for delivery.')).toBeVisible()
  const deliveries = await sent()
  expect(deliveries).toHaveLength(initial + 1)
  expect(deliveries.at(-1)).toMatchObject({ to: 'alice@example.test', text: preview })
})

test('digest rejects unverified recipients, recipient overrides and confirmation reuse', async ({ page, browser, baseURL }) => {
  const origin = baseURL!
  await signIn(page.context(), origin, 'alice')
  const other = await browser.newContext()
  try {
    await signIn(other, origin, 'charlie')
    const verified = { Authorization: `Bearer ${await sessionToken(page)}` }
    const unverified = { Authorization: `Bearer ${(await (await other.request.post(`${origin}/api/auth/token`)).json()).token}` }
    const today = '2026-11-27'
    const preview = (headers: Record<string, string>, data: object) => page.request.post('/api/actions/previewDigest', { headers, data })
    const send = (data: object) => page.request.post('/api/actions/sendDigest', { headers: verified, data })
    expect(await (await preview(unverified, { today })).json()).toMatchObject({ success: false })
    expect(await (await other.request.post(`${origin}/api/actions/previewDigest`, { headers: unverified, data: { today } })).json())
      .toMatchObject({ success: false, error: expect.stringMatching(/verified email/) })
    expect(await (await preview(verified, { today, to: 'anyone@example.test' })).json()).toMatchObject({ success: false })
    const draft = (await (await preview(verified, { today })).json()).data
    const data = { today, token: draft.token }
    expect(await (await send({ ...data, to: 'anyone@example.test' })).json()).toMatchObject({ success: false })

    const changed = { type: 'save', mode: 'create', id: randomUUID(),
      application: { company: 'Changed since preview', role: 'Intern', status: 'Applied', deadline: '2026-11-28', nextAction: '', requisitionId: '' } }
    expect(await (await page.request.post('/api/actions/changeApplication', { headers: verified, data: changed })).json()).toMatchObject({ success: true })
    expect(await (await send(data)).json()).toMatchObject({ success: false, error: expect.stringMatching(/changed/) })

    const current = (await (await preview(verified, { today })).json()).data
    const results = await Promise.all([0, 1].map(async () => (await send({ today, token: current.token })).json()))
    expect(results.filter(result => result.success)).toHaveLength(1)
  } finally {
    await other.close()
  }
})

test('extraction consumes an atomic per-account quota', async ({ page, baseURL }) => {
  await signIn(page.context(), baseURL!, 'diego')
  const headers = { Authorization: `Bearer ${await sessionToken(page)}` }
  const results = await Promise.all(Array.from({ length: 13 }, async (_, i) => {
    const data = { email: `Recruiting note ${i}. Complete the assessment by December 8, 2026.` }
    return (await page.request.post('/api/actions/extractEmail', { headers, data })).json()
  }))
  expect(results.filter(result => result.success)).toHaveLength(12)
  expect(results.filter(result => /daily limit/.test(result.error))).toHaveLength(1)
})

test('OpenAI repeat requests reuse a single validated draft', async ({ page, baseURL }) => {
  await signIn(page.context(), baseURL!, 'bob')
  const headers = { Authorization: `Bearer ${await sessionToken(page)}` }
  const counts = () => fetch(`${process.env.INTERNTRACK_TEST_FIXTURE_ORIGIN}/__fixture/calls`).then(response => response.json())
  const data = { email: 'Complete the assessment by December 8, 2026. Fictional recruitment notice.' }
  const extract = async () => (await page.request.post('/api/actions/extractEmail', { headers, data })).json()
  const before = (await counts()).openai
  const result = await Promise.all([extract(), extract()])
  const success = result.find(response => response.success)
  expect(success).toMatchObject({ success: true, data: { deadline: '2026-12-08' } })
  expect(await extract()).toEqual(success)
  expect((await counts()).openai).toBe(before + 1)
})
