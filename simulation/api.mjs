import { randomInt, randomUUID } from 'node:crypto'

export const account = Object.freeze({ tenantId: 'demo-tenant', apiClientId: 'demo-client' })
export const destination = 'demo@example.invalid'

function newCode() {
  return String(randomInt(1_000_000)).padStart(6, '0')
}

function reply(status, data, headers) {
  return { status, data, headers }
}

// This deliberately models just the states exercised in these examples.
// A real test-mode API response does not include a code.
export function simulate() {
  const challenges = new Map()
  const proofs = new Map()
  const calls = []

  function handle({ path, body, testMode }) {
    const operation = path.split('/').at(-1)
    calls.push(operation)
    if ((operation === 'send' || operation === 'resend') && !testMode) {
      return reply(403, { error: 'FEATURE_NOT_AVAILABLE' })
    }

    if (path === '/v1/challenges/send') {
      if (body?.channel !== 'email' || body.destination !== destination || body.purpose !== 'login') {
        return reply(400, { error: 'VALIDATION_ERROR' })
      }
      const challengeId = 'demo_' + (challenges.size + 1)
      const delivery = {
        challengeId, channel: body.channel, destination,
        expiresAt: new Date(Date.now() + 300_000).toISOString()
      }
      challenges.set(challengeId, {
        delivery, purpose: body.purpose, code: newCode(), state: 'pending', resendCount: 0
      })
      return reply(201, { ...delivery, appliedTtlSec: 300 })
    }

    if (path === '/v1/challenges/validate-assertion') {
      const proof = proofs.get(body?.assertionToken)
      return proof ? reply(200, proof) : reply(401, { error: 'INVALID_TOKEN' })
    }

    const verify = path === '/v1/challenges/verify'
    const challengeId = verify ? body?.challengeId : path.split('/').at(-2)
    const row = challenges.get(challengeId)
    if (!row) return reply(404, { error: 'NOT_FOUND' })
    if (row.state === 'expired') return reply(410, { error: 'CHALLENGE_EXPIRED' })
    if (verify && row.state === 'verified') {
      return reply(200, { message: 'Challenge already verified', challengeId })
    }
    if (row.state !== 'pending') return reply(409, { error: 'INVALID_STATUS' })

    if (verify) {
      if (body.code !== row.code) return reply(401, { error: 'INVALID_CODE', attemptsLeft: 2 })
      row.state = 'verified'
      const assertionToken = randomUUID()
      proofs.set(assertionToken, {
        ...account, challengeId, purpose: row.purpose, status: 'verified',
        valid: true, verifiedAt: Math.floor(Date.now() / 1000)
      })
      return reply(200, { message: 'Challenge verified successfully', challengeId, assertionToken })
    }

    if (body !== undefined) return reply(400, { error: 'VALIDATION_ERROR' })
    if (path === '/v1/challenges/' + challengeId + '/resend') {
      if (row.resendCount) {
        return reply(429, { error: 'RESEND_COOLDOWN', retryAfterSeconds: 30 }, { 'Retry-After': '30' })
      }
      row.code = newCode()
      row.resendCount++
      return reply(200, { ...row.delivery, resendCount: row.resendCount })
    }

    if (path === '/v1/challenges/' + challengeId + '/cancel') {
      row.state = 'cancelled'
      return reply(200, { challengeId, status: 'CANCELLED' })
    }

    return reply(404, { error: 'NOT_FOUND' })
  }

  return {
    handle, calls,
    codeFor: id => challenges.get(id).code,
    expire: id => { challenges.get(id).state = 'expired' },
    leaked: value => [...proofs.keys()].some(proof => value.includes(proof))
  }
}
