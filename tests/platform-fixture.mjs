import { createServer } from 'node:http'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { readFile, writeFile, rm, mkdtemp, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Entirely local. The ephemeral key is trusted only by the generated test
// Worker config. Production uses the key and issuer provided by DeepSpace.
const keyPair = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const issuer = 'urn:interntrack:local-platform-fixture'
const users = new Map(['Alice', 'Bob', 'Charlie', 'Diego'].map(name => [name.toLowerCase(), {
  id: `fixture-${name.toLowerCase()}-${randomUUID()}`, name, email: `${name.toLowerCase()}@example.test`,
  emailVerified: name !== 'Charlie', image: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
}]))
function jwt(user) {
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${encode({ alg: 'ES256', typ: 'JWT' })}.${encode({ sub: user.id, name: user.name, email: user.email, iss: issuer, iat: now, exp: now + 3600 })}`
  return `${body}.${sign('sha256', Buffer.from(body), { key: keyPair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}
const deliveries = []
const calls = { openai: 0, exa: 0 }
const server = createServer(async (req, res) => {
  const account = /(?:^|;\s*)interntrack_fixture=([a-z]+)/.exec(req.headers.cookie ?? '')?.[1]
  const user = users.get(account)
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  const json = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  if (path === '/api/auth/get-session') return json(user ? { user, session: { id: user.id, userId: user.id, expiresAt: new Date(Date.now() + 3600000).toISOString() } } : null)
  if (path === '/api/auth/token') return user ? json({ token: jwt(user) }) : json({ error: 'Sign in' }, 401)
  if (path === '/api/auth/sign-out') return json({ success: true })
  if (path === '/api/integrations/openai/chat-completion') {
    if (req.headers.authorization !== 'Bearer local-fixture-only') return json({ success: false }, 401)
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    if (input.messages[0].role !== 'system' || input.messages[1].role !== 'user' ||
        typeof JSON.parse(input.messages[1].content).recruitmentEmail !== 'string') {
      return json({ success: false }, 400)
    }
    calls.openai++
    return json({ success: true, data: { choices: [{ message: { content: JSON.stringify({
      company: 'Birch Robotics', role: 'Systems Intern', status: 'Assessment', requisitionId: 'BIRCH-42',
      deadline: '2026-12-08', deadlineEvidence: 'Complete the assessment by December 8, 2026.',
      nextAction: 'Complete the assessment',
    }) } }] } })
  }
  if (path === '/api/integrations/exa/search') {
    if (req.headers.authorization !== 'Bearer local-fixture-only') return json({ success: false }, 401)
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    if (!input.query.includes('"Copper Finch"') || input.numResults !== 6) return json({ success: false }, 400)
    calls.exa++
    return json({ success: true, data: { results: [
      { title: 'Copper Finch interview guide', url: 'https://copperfinch.example/careers/interviews', text: 'A guide for candidates.' },
      { title: 'Unsafe URL', url: 'javascript:alert(1)' },
    ] } })
  }
  if (path === '/api/integrations/email/send') {
    if (req.headers.authorization !== 'Bearer local-fixture-only') return json({ success: false }, 401)
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    if (input.to !== 'alice@example.test' || input.from !== 'NextStep <nextstep@app.space>' ||
        !input.text.includes('Deadline checklist') || input.html || input.cc || input.bcc) {
      return json({ success: false }, 400)
    }
    deliveries.push(input)
    return json({ success: true, data: { id: randomUUID() } })
  }
  if (path === '/__fixture/calls') return json(calls)
  if (path === '/__fixture/deliveries') return json(deliveries)
  return json({ error: 'Unexpected fixture endpoint' }, 404)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')

const temp = await mkdtemp(join(await realpath(tmpdir()), 'interntrack-test-'))
const fixturePath = `.wrangler.deepspace.interntrack-${randomUUID()}.toml`
let exit = 1
try {
  const config = await readFile('wrangler.toml', 'utf8')
  const publicKey = keyPair.publicKey.export({ type: 'spki', format: 'pem' })
  const localUrl = `http://127.0.0.1:${server.address().port}`
  const vars = {
    AUTH_JWT_PUBLIC_KEY: publicKey, AUTH_JWT_ISSUER: issuer, AUTH_WORKER_URL: localUrl,
    API_WORKER_URL: localUrl, APP_OWNER_JWT: 'local-fixture-only',
  }
  const lines = Object.entries(vars).map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n')
  // Format-valid identity reserved for the offline test fixture. The checked-in
  // config remains unregistered until the owner runs deepspace app init.
  await writeFile(fixturePath, config.replace('__APP_ID__', 'app_00000000000000000000000000').replace('[vars]', `[vars]\n${lines}`), { mode: 0o600 })
  const args = process.argv.slice(2)
  const vite = 'node_modules/vite/bin/vite.js'
  const port = process.env.DEEPSPACE_PORT ?? '5191'
  const command = args[0] === '--build' ? [vite, 'build'] :
    args[0] === '--demo' ? [vite, '--bypass-lock', '--host', '127.0.0.1', '--port', port, '--strictPort'] :
    ['node_modules/@playwright/test/cli.js', 'test', '--config', 'tests/playwright.config.ts', ...args]
  const child = spawn(process.execPath, command, {
    stdio: 'inherit',
    env: {
      ...process.env, XDG_CONFIG_HOME: temp, WRANGLER_LOG_PATH: join(temp, 'wrangler.log'),
      CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH: fixturePath, INTERNTRACK_TEST_FIXTURE_ORIGIN: localUrl, INTERNTRACK_TEST_DIR: temp,
    },
  })
  const stop = () => child.kill('SIGTERM')
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  const [code] = await once(child, 'exit')
  process.off('SIGINT', stop)
  process.off('SIGTERM', stop)
  exit = code ?? 1
} finally {
  server.closeAllConnections()
  server.close()
  await rm(fixturePath, { force: true })
  await rm(temp, { force: true, recursive: true })
}
process.exitCode = exit
