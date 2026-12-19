// Preload only in a forked CLI subprocess. The parent owns the simulated API.
import { localFetch } from './transport.mjs'

if (!process.send) throw new Error('Run npm run cli from the project root.')

globalThis.fetch = localFetch(request => new Promise(resolve => {
  // Each command makes one request at a time, including verify --validate.
  process.once('message', resolve)
  process.send(request)
}))
