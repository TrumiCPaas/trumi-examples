// Keep this state on the server. Only the submitted code comes from the form.
export async function beginLogin(client, account, destination) {
  const purpose = 'login'
  const { challengeId } = await client.otp.send(
    { channel: 'email', destination, purpose },
    { testMode: true }
  )
  return { challengeId, purpose, tenantId: account.tenantId, apiClientId: account.apiClientId }
}

export async function confirmLogin(client, session, code) {
  const expected = { ...session }
  const result = await client.otp.verify({ challengeId: expected.challengeId, code })

  // HTTP 200 can also mean the challenge was verified earlier.
  if (result.outcome !== 'verified') return false

  const proof = await client.otp.validate({ assertionToken: result.assertionToken }, expected)
  // The application must atomically consume its pending session before granting access.
  return proof.valid
}
