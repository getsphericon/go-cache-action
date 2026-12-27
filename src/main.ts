import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as cache from '@actions/cache'
import * as core from '@actions/core'
import { age, list, moveInto } from './build-cache.ts'
import { Checkout } from './checkout.ts'
import { downloads } from './modules.ts'
import { keys, whatToSave, type Key } from './plan.ts'
import { run } from './run.ts'
import { deltaDir, write } from './state.ts'

function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set: this runs in GitHub Actions only`)
  }
  return value
}

async function timed<T>(what: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now()
  const result = await work()
  core.info(`${what}: ${((performance.now() - start) / 1000).toFixed(1)} s`)
  return result
}

const restore = (what: string, path: string, key: Key) =>
  timed(what, () => cache.restoreCache([path], key.primary, key.restore))

async function main(): Promise<void> {
  const event = JSON.parse(await readFile(env('GITHUB_EVENT_PATH'), 'utf8')) as {
    repository?: { default_branch?: string }
  }
  const save = whatToSave(
    {
      event: env('GITHUB_EVENT_NAME'),
      ref: env('GITHUB_REF'),
      defaultBranch: event.repository?.default_branch,
    },
    core.getInput('save'),
  )
  const go = JSON.parse(await run('go', ['env', '-json', 'GOCACHE', 'GOMODCACHE', 'GOVERSION'])) as {
    GOCACHE: string
    GOMODCACHE: string
    GOVERSION: string
  }
  const checkout = new Checkout(env('GITHUB_WORKSPACE'))
  const files = await checkout.date()
  core.info(`${files} files dated by their content`)

  const all = keys({
    name: core.getInput('name', { required: true }),
    platform: `${env('RUNNER_OS')}-${env('RUNNER_ARCH')}`,
    goVersion: go.GOVERSION,
    sums: await checkout.sums(),
    sha: env('GITHUB_SHA'),
    ref: env('GITHUB_REF').replaceAll('/', '-'),
    run: `${env('GITHUB_RUN_ID')}-${env('GITHUB_RUN_ATTEMPT')}`,
  })
  // One after another: they share the runner's network and disk.
  const modules = await restore('Modules', downloads(go.GOMODCACHE), all.modules)
  await restore('Build cache', go.GOCACHE, all.build)
  const base = await list(go.GOCACHE)
  let delta: string[] = []
  if (save === 'delta') {
    await restore('Build cache of this pull request', deltaDir(go.GOCACHE), all.delta)
    delta = await moveInto(go.GOCACHE, deltaDir(go.GOCACHE))
  }
  const aged = Date.now()
  await timed('Dating the entries back', () => age(go.GOCACHE, aged))
  core.info(`${base.length} entries restored, ${delta.length} of this pull request`)

  await write(join(env('RUNNER_TEMP'), `go-cache-${randomUUID()}.json`), {
    save,
    keys: all,
    goCache: go.GOCACHE,
    modCache: go.GOMODCACHE,
    aged,
    modulesHit: modules === all.modules.primary,
    base,
    delta,
  })
}

try {
  await main()
} catch (error) {
  core.setFailed(error instanceof Error ? error : String(error))
}
