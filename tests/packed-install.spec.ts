import { execFile as execFileCallback, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const execFile = promisify(execFileCallback)
const require = createRequire(import.meta.url)
const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DSH_PACKAGE = require.resolve('@deepseek-ai/dsh/package.json')
const DSH_CLI = join(dirname(DSH_PACKAGE), 'lib', 'bin.js')

let temporaryRoots: string[] = []

afterEach(async () => {
  await Promise.all(temporaryRoots.map(root => rm(root, { recursive: true, force: true })))
  temporaryRoots = []
})

async function temporaryRoot(prefix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), prefix))
  temporaryRoots.push(root)
  return root
}

async function availablePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('failed to reserve an IPv4 port')
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  return address.port
}

async function waitForWeb(url: string, child: ReturnType<typeof spawn>, output: () => string): Promise<void> {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`DSH Web exited before serving ${url}:\n${output()}`)
    try {
      const response = await fetch(url)
      if (response.status < 500) return
    } catch {
      // The listener has not bound yet.
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`DSH Web did not serve ${url} within 30 seconds:\n${output()}`)
}

describe('published Bundle contract', () => {
  it('packs, installs, composes, and starts through official DSH', async () => {
    const pnpmCli = process.env.npm_execpath ?? 'pnpm'
    const packRoot = await temporaryRoot('dsh-todo-pack-')
    const dshHome = await temporaryRoot('dsh-todo-home-')
    const pnpmIsScript = /\.(?:c?js|mjs)$/u.test(pnpmCli)
    await execFile(pnpmIsScript ? process.execPath : pnpmCli, [
      ...pnpmIsScript ? [pnpmCli] : [],
      'pack', '--pack-destination', packRoot,
    ], {
      cwd: PROJECT_ROOT,
      env: process.env,
    })
    const archiveName = (await readdir(packRoot)).find(name => name.endsWith('.tgz'))
    if (!archiveName) throw new Error('pnpm pack did not produce a tarball')
    const archive = join(packRoot, archiveName)
    const environment = { ...process.env, DSH_HOME: dshHome }

    const { stderr: installDiagnostics } = await execFile(process.execPath, [
      DSH_CLI, 'plugin', '--profile', 'web', 'add', archive,
    ], {
      cwd: PROJECT_ROOT,
      env: environment,
    })
    expect(installDiagnostics).not.toContain('Issues with peer dependencies')
    expect(installDiagnostics).not.toContain('missing peer')
    const { stdout: dumped } = await execFile(process.execPath, [DSH_CLI, '--profile', 'web', '--dump-config'], {
      cwd: PROJECT_ROOT,
      env: environment,
    })
    expect(dumped).toContain('# == dsh-todo-freshness-guard')
    expect(dumped).toContain('name: dsh-todo-freshness-guard')
    expect(dumped).toContain('reminderAfterCalls: 5')
    expect(dumped).toContain('blockAfterCalls: 8')

    const installedManifest = JSON.parse(await readFile(
      join(dshHome, 'profiles', 'web', 'node_modules', 'dsh-todo-freshness-guard', 'package.json'),
      'utf8',
    )) as { dsh?: { bundle?: { patch?: string } } }
    expect(installedManifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')

    const port = await availablePort()
    let output = ''
    const child = spawn(process.execPath, [
      DSH_CLI,
      'web',
      '--host', '127.0.0.1',
      '--port', String(port),
    ], { cwd: PROJECT_ROOT, env: environment, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', chunk => { output += String(chunk) })
    child.stderr.on('data', chunk => { output += String(chunk) })
    try {
      await waitForWeb(`http://127.0.0.1:${port}/`, child, () => output)
    } finally {
      if (child.exitCode === null) child.kill('SIGTERM')
      await Promise.race([
        once(child, 'exit'),
        new Promise(resolve => setTimeout(resolve, 5_000)),
      ])
      if (child.exitCode === null) child.kill('SIGKILL')
    }
  }, 90_000)
})
