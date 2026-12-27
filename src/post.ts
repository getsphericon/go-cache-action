import * as cache from '@actions/cache'
import * as core from '@actions/core'
import { drop, linkInto, list, used } from './build-cache.ts'
import { Checkout } from './checkout.ts'
import { deleteOlder } from './entries.ts'
import { complete, downloads } from './modules.ts'
import type { Key } from './plan.ts'
import { deltaDir, read, type State } from './state.ts'

// Entries of a family kept beside the one just saved: a run that started earlier may be reading it.
const keepBefore = 1

async function save(path: string, key: Key): Promise<void> {
  // -1: not saved, and the toolkit has said why (another run was first, a read-only token).
  if ((await cache.saveCache([path], key.primary)) === -1) {
    return
  }
  try {
    const deleted = await deleteOlder(
      {
        api: process.env['GITHUB_API_URL'] ?? 'https://api.github.com',
        name: process.env['GITHUB_REPOSITORY'] ?? '',
        ref: process.env['GITHUB_REF'] ?? '',
        token: core.getInput('token'),
      },
      key.family,
      key.primary,
      keepBefore,
    )
    core.info(`${key.primary} saved, ${deleted} older entries deleted`)
  } catch (error) {
    core.info(`${key.primary} saved, the older entries stay: ${String(error)}`)
  }
}

async function saveModules(state: State): Promise<void> {
  const { primary } = state.keys.modules
  const path = downloads(state.modCache)
  if (state.modulesHit) {
    return
  }
  // Another job of the run may have saved it since.
  if ((await cache.restoreCache([path], primary, [], { lookupOnly: true })) !== undefined) {
    return
  }
  const checkout = new Checkout(process.env['GITHUB_WORKSPACE'] ?? process.cwd())
  await complete(state.modCache, await checkout.goMods())
  await save(path, state.keys.modules)
}

async function saveBase(state: State): Promise<void> {
  const base = new Set(state.base)
  const now = await used(state.goCache, state.aged)
  const built = now.filter((entry) => !base.has(entry)).length
  core.info(`${now.length} entries used, ${built} of them built by this job`)
  if (built === 0) {
    core.info('Nothing new to save')
    return
  }
  const keep = new Set(now)
  await drop(
    state.goCache,
    (await list(state.goCache)).filter((entry) => !keep.has(entry)),
  )
  await save(state.goCache, state.keys.build)
}

async function saveDelta(state: State, failed: boolean): Promise<void> {
  const base = new Set(state.base)
  const before = new Set(state.delta.filter((entry) => !base.has(entry)))
  const now = new Set((await used(state.goCache, state.aged)).filter((entry) => !base.has(entry)))
  const fresh = [...now].filter((entry) => !before.has(entry)).length
  // A job that failed may not have reached all it needs of the last run's delta.
  const entries = [...(failed ? now.union(before) : now)]
  core.info(`${entries.length} entries beyond the restored cache, ${fresh} of them new`)
  if (fresh === 0) {
    core.info('Nothing new to save')
    return
  }
  const dir = deltaDir(state.goCache)
  await linkInto(dir, state.goCache, entries)
  await save(dir, state.keys.delta)
}

async function post(): Promise<void> {
  const state = await read()
  if (state === undefined || state.save === 'none') {
    return
  }
  const failed = core.getInput('job-status') !== 'success'
  if (state.save === 'delta') {
    await saveDelta(state, failed)
    return
  }
  // What a failed job did not use says nothing: the runs to come still need it.
  if (failed) {
    core.info('The job failed: the caches stay as they were')
    return
  }
  await saveModules(state)
  await saveBase(state)
}

// A failed upload may close a file the toolkit still reads, and the error reaches no caller
// (actions/toolkit; actions/cache does the same). A cache not saved never fails the job.
process.on('uncaughtException', (error) => core.warning(error.message))
try {
  await post()
} catch (error) {
  core.warning(`The Go cache was not saved: ${error instanceof Error ? error.message : error}`)
}
// The toolkit's connections would hold the process open for minutes (actions/cache#1217).
process.exit(0)
