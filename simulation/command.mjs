import { fork } from 'node:child_process'
import { once } from 'node:events'
import { credentials } from './transport.mjs'
import { destination } from './api.mjs'

const cli = new URL('../node_modules/@trumi/cli/bin/trumi.mjs', import.meta.url)
const preload = new URL('./cli-fetch.mjs', import.meta.url)

// Run the installed CLI, never a command from PATH. Only stdin carries user input.
export async function command(api, args, input) {
  const child = fork(cli, ['otp', ...args, '--json'], {
    silent: true,
    windowsHide: true,
    timeout: 15_000,
    env: { SystemRoot: process.env.SystemRoot, ...credentials },
    execArgv: ['--import', preload.href]
  })
  child.on('message', request => child.send(api.handle(request)))

  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', text => { stdout += text })
  child.stderr.setEncoding('utf8').on('data', text => { stderr += text })
  child.stdin.on('error', () => child.kill())
  child.stdin.end(input === undefined ? '' : input + '\n')
  const [exit] = await once(child, 'close')

  const protectedFields = [destination, input, credentials.TRUMI_API_KEY,
    credentials.TRUMI_API_SECRET, 'sha256=']
  if (stderr || api.leaked(stdout) || protectedFields.some(v => v && stdout.includes(v))) {
    throw new Error('CLI output failed the privacy check.')
  }

  let result
  try {
    result = JSON.parse(stdout)
  } catch {
    throw new Error('Expected a JSON result from the installed CLI.')
  }
  if (exit === null || result.ok !== (exit === 0)) throw new Error('Unexpected CLI exit status.')
  return { ...result, exit }
}
