import assert from 'node:assert/strict'
import { Trumi, TrumiError } from '@trumi/sdk'
import { beginLogin, confirmLogin } from './login.mjs'
import { account, destination, simulate } from '../simulation/api.mjs'
import { credentials, localFetch } from '../simulation/transport.mjs'

const api = simulate()
globalThis.fetch = localFetch(api.handle)
const client = new Trumi({
  baseUrl: credentials.TRUMI_API_URL,
  apiKey: credentials.TRUMI_API_KEY,
  apiSecret: credentials.TRUMI_API_SECRET
})

console.log('SDK simulation | No network requests or deliveries.')
const start = () => beginLogin(client, account, destination)
const session = await start()
const code = api.codeFor(session.challengeId)
assert.equal(await confirmLogin(client, session, code), true)
console.log('Sign-in | Sent, verified and validated for this session.')

// Model a second form submission after another request has already succeeded.
assert.equal(await confirmLogin(client, session, code), false)
console.log('Repeat submission | No new assertion. Access denied.')

const retry = await start()
const resent = await client.otp.resend({ challengeId: retry.challengeId }, { testMode: true })
assert.equal(resent.resendCount, 1)
console.log('Resend | Requested a new code for a separate pending challenge.')

// Simulate an impatient second click. Stop at 429 and surface the wait.
try {
  await client.otp.resend({ challengeId: retry.challengeId }, { testMode: true })
  assert.fail('Expected the simulated cooldown.')
} catch (error) {
  if (!(error instanceof TrumiError) || error.status !== 429 || error.cached) throw error
  assert.equal(error.retryAfterSeconds, 30)
  console.log('Cooldown | Wait ' + error.retryAfterSeconds + ' seconds. No automatic retry.')
}

const abandoned = await start()
assert.notEqual(abandoned.challengeId, retry.challengeId)
const cancelled = await client.otp.cancel({ challengeId: abandoned.challengeId })
assert.equal(cancelled.status, 'CANCELLED')
console.log('Cancel | Cancelled a third pending challenge.')

assert.deepEqual(api.calls, [
  'send', 'verify', 'validate-assertion', 'verify',
  'send', 'resend', 'resend', 'send', 'cancel'
])
