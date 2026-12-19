import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { Trumi } from '@trumi/sdk'
import { beginLogin, confirmLogin } from '../examples/login.mjs'
import { account, destination, simulate } from '../simulation/api.mjs'
import { credentials, localFetch } from '../simulation/transport.mjs'
import { command } from '../simulation/command.mjs'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const versions = JSON.parse(read('versions.json'))
const sdk = JSON.parse(read('node_modules/@trumi/sdk/package.json'))
const cli = JSON.parse(read('node_modules/@trumi/cli/package.json'))

test('the installed versions, documented setup and CI pins agree', () => {
  const workflow = read('.github/workflows/ci.yml')
  const setup = read('README.md')
  assert.ok(workflow.includes('node: [' + versions.node.join(', ') + ']'))
  for (const [pkg, pinned] of [[sdk, versions.sdk], [cli, versions.cli]]) {
    assert.equal(pkg.name, pinned.name)
    assert.equal(pkg.version, pinned.version)
    assert.match(pinned.commit, /^[0-9a-f]{40}$/)
    assert.ok(workflow.includes('repository: ' + pinned.repository))
    assert.ok(workflow.includes('ref: ' + pinned.commit))
    assert.ok(setup.includes('checkout --detach ' + pinned.commit))
    const archive = './' + pkg.name.slice(1).replace('/', '-') + '-' + pkg.version + '.tgz'
    assert.ok(setup.includes(archive) && workflow.includes(archive))
  }
  assert.equal(cli.dependencies['@trumi/sdk'], sdk.version)
})

for (const [file, tool] of [['server', 'SDK'], ['terminal', 'CLI']]) {
  test(tool + ' demo matches the documented outcomes and ignores inherited configuration', () => {
    const result = spawnSync(process.execPath, ['examples/' + file + '.mjs'], {
      windowsHide: true, timeout: 45_000, encoding: 'utf8',
      env: {
        SystemRoot: process.env.SystemRoot, TRUMI_API_URL: 'invalid',
        TRUMI_API_KEY: 'ignored-key', TRUMI_API_SECRET: 'ignored-secret'
      }
    })
    assert.ok(result.status === 0 && !result.stderr, 'Run the individual demo to diagnose a failure.')
    const expected = [
      tool + ' simulation | No network requests or deliveries.',
      'Sign-in | Sent, verified and validated for this session.',
      'Repeat submission | No new assertion. Access denied.',
      'Resend | Requested a new code for a separate pending challenge.',
      'Cooldown | Wait 30 seconds. No automatic retry.',
      'Cancel | Cancelled a third pending challenge.'
    ]
    const output = result.stdout.trimEnd().replaceAll('\r\n', '\n')
    assert.ok(output === expected.join('\n'), 'Unexpected demo output.')
    assert.ok(read('README.md').replaceAll('\r\n', '\n').includes(expected.slice(1).join('\n')))
  })
}

function server(t) {
  const api = simulate()
  t.mock.method(globalThis, 'fetch', localFetch(api.handle))
  const client = new Trumi({
    baseUrl: credentials.TRUMI_API_URL, apiKey: credentials.TRUMI_API_KEY, apiSecret: credentials.TRUMI_API_SECRET
  })
  return { api, client }
}

// Change exactly one digit without relying on a reserved code.
function wrong(code) {
  return (code[0] === '0' ? '1' : '0') + code.slice(1)
}

test('SDK rejects a code for the wrong server session', async t => {
  const { client, api } = server(t)
  const session = await beginLogin(client, account, destination)
  const other = { ...session, apiClientId: 'different-client' }
  await assert.rejects(confirmLogin(client, other, api.codeFor(session.challengeId)), { kind: 'session' })
  assert.deepEqual(api.calls, ['send', 'verify', 'validate-assertion'])
})

for (const expired of [false, true]) {
  const expected = expired ? 'CHALLENGE_EXPIRED' : 'INVALID_CODE'

  test('SDK stops after ' + expected, async t => {
    const { client, api } = server(t)
    const session = await beginLogin(client, account, destination)
    if (expired) api.expire(session.challengeId)
    const code = api.codeFor(session.challengeId)
    await assert.rejects(confirmLogin(client, session, expired ? code : wrong(code)), {
      status: expired ? 410 : 401, code: expected
    })
    assert.deepEqual(api.calls, ['send', 'verify'])
  })

  test('CLI stops after ' + expected, async () => {
    const api = simulate()
    const sent = await command(api, ['send', '--channel', 'email', '--purpose', 'login', '--stdin'], destination)
    if (expired) api.expire(sent.challengeId)
    const code = api.codeFor(sent.challengeId)
    const result = await command(api, [
      'verify', '--id', sent.challengeId, '--stdin', '--validate',
      '--tenant', account.tenantId, '--client', account.apiClientId, '--purpose', 'login'
    ], expired ? code : wrong(code))
    assert.equal(result.exit, 1)
    assert.equal(result.error.code, expected)
    assert.equal(result.error.status, expired ? 410 : 401)
    assert.deepEqual(api.calls, ['send', 'verify'])
  })
}

test('CLI can validate a fresh assertion from a trusted process through stdin', async t => {
  const { client, api } = server(t)
  const { challengeId } = await beginLogin(client, account, destination)
  const verified = await client.otp.verify({ challengeId, code: api.codeFor(challengeId) })
  const result = await command(api, [
    'validate', '--id', challengeId, '--stdin',
    '--tenant', account.tenantId, '--client', account.apiClientId, '--purpose', 'login'
  ], verified.assertionToken)
  assert.equal(result.exit, 0)
  assert.equal(result.validated, true)
  assert.deepEqual(api.calls, ['send', 'verify', 'validate-assertion'])
})

test('the simulator refuses live deliveries and off-origin requests', async t => {
  const { client, api } = server(t)
  await assert.rejects(client.otp.send({ channel: 'email', destination, purpose: 'login' },
    { testMode: false }), { status: 403 })
  await assert.rejects(fetch('https://other.example.invalid', {}), /Expected a signed request/)
  assert.deepEqual(api.calls, ['send'])
})
