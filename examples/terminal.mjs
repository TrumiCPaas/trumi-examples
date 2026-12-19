import assert from 'node:assert/strict'
import { account, destination, simulate } from '../simulation/api.mjs'
import { command } from '../simulation/command.mjs'

const api = simulate()
const run = (args, input) => command(api, args, input)
const purpose = 'login'

async function start() {
  const sent = await run(['send', '--channel', 'email', '--purpose', purpose, '--stdin'], destination)
  assert.ok(sent.ok && sent.mode === 'test')
  return sent.challengeId
}

console.log('CLI simulation | No network requests or deliveries.')
const id = await start()
const code = api.codeFor(id)
const verify = [
  'verify', '--id', id, '--stdin', '--validate',
  '--tenant', account.tenantId, '--client', account.apiClientId, '--purpose', purpose
]
// The CLI keeps the assertion in memory between verification and validation.
const verified = await run(verify, code)
assert.ok(verified.ok && verified.validated === true)
console.log('Sign-in | Sent, verified and validated for this session.')

const repeated = await run(verify, code)
assert.equal(repeated.exit, 3)
assert.equal(repeated.error.code, 'PREVIOUSLY_VERIFIED')
console.log('Repeat submission | No new assertion. Access denied.')

const retryId = await start()
const resend = ['resend', '--id', retryId, '--test']
const resent = await run(resend)
assert.ok(resent.ok && resent.challengeId === retryId)
console.log('Resend | Requested a new code for a separate pending challenge.')

const cooldown = await run(resend)
assert.equal(cooldown.exit, 1)
assert.equal(cooldown.error.status, 429)
assert.equal(cooldown.error.cached, false)
assert.equal(cooldown.error.retryAfterSeconds, 30)
console.log('Cooldown | Wait ' + cooldown.error.retryAfterSeconds + ' seconds. No automatic retry.')

const abandonedId = await start()
assert.notEqual(abandonedId, retryId)
const cancelled = await run(['cancel', '--id', abandonedId])
assert.ok(cancelled.ok && cancelled.status === 'CANCELLED')
console.log('Cancel | Cancelled a third pending challenge.')

assert.deepEqual(api.calls, [
  'send', 'verify', 'validate-assertion', 'verify',
  'send', 'resend', 'resend', 'send', 'cancel'
])
