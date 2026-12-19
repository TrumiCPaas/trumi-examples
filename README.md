# Trumi OTP examples

Run the same one-time password (OTP) sign-in with the [Node.js SDK](https://github.com/TrumiCPaas/trumi-node) or the [Trumi CLI](https://github.com/TrumiCPaas/trumi-cli). Both examples use installed packages and an in-memory API. You can run them without a Trumi account. No code leaves your machine and no message is delivered.

| Start here | Run after setup | What to look for |
| --- | --- | --- |
| [Server sign-in](examples/server.mjs) | `npm run server` | Bind the assertion to the original server session. |
| [Terminal sign-in](examples/terminal.mjs) | `npm run cli` | Pipe an OTP to the installed CLI and validate it in the same process. |

## Install from source

Use Node.js 22 or 24, npm and Git. The SDK and CLI are release candidates. [versions.json](versions.json) lists the compatible versions and exact public commits. Run these commands from a clean checkout of this repository. Downloading the sources and installing the SDK build tools requires network access.

```sh
git clone https://github.com/TrumiCPaas/trumi-node.git .sources/sdk
git -C .sources/sdk checkout --detach cc25aaf600a0f18a3261257ac64442ccbb8a1a84
git clone https://github.com/TrumiCPaas/trumi-cli.git .sources/cli
git -C .sources/cli checkout --detach f66ecce4e7362190fbb624ff390fe9759e35c342

cd .sources/sdk
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm pack --offline --ignore-scripts --pack-destination ../..
cd ../cli
npm pack --offline --ignore-scripts --pack-destination ../..
cd ../..
```

Install both archives together. This resolves the CLI's SDK dependency locally. If you already have the matching archives, put them in the repository root and start here.

```sh
npm install --offline --ignore-scripts --no-save --no-audit --no-fund ./trumi-sdk-0.1.0-rc.4.tgz ./trumi-cli-0.1.0-rc.4.tgz
npm run server
npm run cli
npm run check
```

The examples ignore your Trumi environment variables. The CLI example runs the local package directly, so it works even if another program has installed a command named `trumi`.

## Expected output

Each example identifies itself as a simulation, then prints the same five lines.

```text
Sign-in | Sent, verified and validated for this session.
Repeat submission | No new assertion. Access denied.
Resend | Requested a new code for a separate pending challenge.
Cooldown | Wait 30 seconds. No automatic retry.
Cancel | Cancelled a third pending challenge.
```

The [simulator](simulation/api.mjs) generates a fresh six-digit string for each challenge and keeps it in memory. The examples read it from the simulator to stand in for user input. The SDK signs each request. The [local transport](simulation/transport.mjs) checks the request shape and returns synthetic responses. It never forwards traffic to a network or verifies the cryptographic signature.

## Follow a sign-in

1. **Send.** The [server helper](examples/login.mjs) chooses the purpose and saves the challenge ID with the trusted tenant and API client IDs. Only the code should come from the form. Keep it as a string to preserve leading zeros.
2. **Verify.** The SDK calls `otp.verify` once. The CLI example runs `otp verify` with `--stdin`, `--validate` and the trusted session fields. It pipes the code privately and reads the JSON result. The assertion stays in the CLI process.
3. **Validate.** The SDK calls `otp.validate` with the fresh assertion and the original session. The CLI performs this step internally with `--validate`. A mismatched challenge, tenant, client or purpose fails the check. A real server must atomically consume the pending session once before granting access.
4. **Handle a duplicate form submission.** The examples deliberately submit the same challenge twice to demonstrate HTTP 200 without a new assertion. Stop when the SDK returns `previously_verified` or the CLI reports `PREVIOUSLY_VERIFIED` and exits with code 3. The second submission cannot authorize a new sign-in.

The resend and cancel operations use two additional pending challenges. A second resend simulates a rapid second click. The 30-second wait comes from the simulator's response. Your application should use the wait returned for its own request.

### Terminal walkthrough

The [terminal example](examples/terminal.mjs) passes these arguments to the installed CLI. Run `npm run cli` to keep the simulator attached. Running the commands directly in a configured shell would contact your service.

| CLI arguments | Input and result |
| --- | --- |
| `otp send --channel email --purpose login --stdin --json` | The simulator supplies the destination on stdin. The command returns a test challenge ID. |
| `otp verify --id ID --stdin --validate --tenant TENANT --client CLIENT --purpose login --json` | The code arrives on stdin. Require exit code 0 and `validated: true`. |
| `otp resend --id SECOND_ID --test --json` | The first request succeeds. The second exits with code 1 and reports the cooldown. |
| `otp cancel --id THIRD_ID --json` | Check for `CANCELLED` on the separate pending challenge. |

If a trusted process already has the assertion, the CLI can also run `otp validate` directly with `--stdin` and the expected session fields. A standalone `otp verify` discards the assertion. Use `verify --validate` to keep both steps together.

## Handle failures

| Response | What to do |
| --- | --- |
| 401 `INVALID_CODE` | Deny access. Show the remaining attempts when available. Wait for new input before verifying again. |
| 410 `CHALLENGE_EXPIRED` | Start a fresh challenge if the user still wants to sign in. |
| 429 `RESEND_COOLDOWN` | Honor `retryAfterSeconds` before offering another resend. A cached response can contain a stale wait. Confirm the current state before proceeding. |
| 202, timeout or network error | The outcome is uncertain. Preserve the request and its idempotency key, if supplied. Check the current state before attempting another action. |

`npm run check` runs both examples, checks their output and exercises invalid and expired codes, a mismatched session, and standalone CLI validation. The latter accepts a fresh assertion from a trusted process over stdin. The tests also check the simulator's safeguards against live delivery and external origins.

## Testing against an authorized service

These scripts always run locally. A service integration is a separate exercise. Use only an approved test account, its isolated environment and a destination you control. Supply the names in [config.example](config.example) through your server's secret manager.

| Variable | Purpose |
| --- | --- |
| `TRUMI_API_URL` | Authorized HTTPS origin, without a path or query string |
| `TRUMI_API_KEY` | API key for the test client |
| `TRUMI_API_SECRET` | Signing secret for that client |

Confirm the account, tenant, API client and purpose before testing. Trumi test mode skips delivery and omits the OTP from the response. Only complete verification if you have an authorized source for the code tied to that challenge. Otherwise stop and record which step remains unverified. Never substitute a fixed code or look for one in logs.

Keep destinations, codes, assertions and credentials out of shell arguments, files and logs. For the API contract, see the [OpenAPI specification](https://github.com/TrumiCPaas/trumi-openapi).

## Contributing

[Contribution guidelines](CONTRIBUTING.md) · [Report a vulnerability privately](SECURITY.md)

## License

[MIT](LICENSE) · Copyright (c) 2026 Lucas Marquez
