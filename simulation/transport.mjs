// Both demos route the real client's fetch calls to an in-memory service.
// There is deliberately no fallback to the network.
export const origin = 'https://otp.example.invalid'
export const credentials = Object.freeze({
  TRUMI_API_URL: origin,
  TRUMI_API_KEY: 'demo-key-only',
  TRUMI_API_SECRET: 'demo-secret-only'
})

export function localFetch(handle) {
  return async (url, init) => {
    const { method, headers, body } = init
    const target = new URL(url)
    if (target.origin !== origin || target.search || target.hash ||
        !target.pathname.startsWith('/v1/challenges/') || method !== 'POST' ||
        init.redirect !== 'manual' || headers['X-API-Key'] !== credentials.TRUMI_API_KEY ||
        !/^sha256=[a-f0-9]{64}$/.test(headers['X-Signature'] ?? '')) {
      throw new Error('Expected a signed request to the simulator.')
    }
    // Only send the fields the simulator needs across the subprocess pipe.
    const result = await handle({
      path: target.pathname,
      testMode: headers['X-Test-Mode'] === 'true',
      body: body ? JSON.parse(body) : undefined
    })
    return Response.json(result.data, { status: result.status, headers: result.headers })
  }
}
