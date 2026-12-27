import { createHash } from 'node:crypto'

// What the last step saves: the caches every run reads, what a pull request adds to them, or nothing.
export type Save = 'base' | 'delta' | 'none'

export interface Run {
  event: string
  ref: string
  defaultBranch: string | undefined
}

// Not every event on the default branch may write the entries that all runs read:
// `pull_request_target` and `workflow_run` have its ref too, and may build the code of a fork.
const trustedEvents = new Set(['push', 'schedule', 'workflow_dispatch'])

export function whatToSave(run: Run, input: string): Save {
  switch (input) {
    case 'never':
      return 'none'
    case 'always':
      return 'base'
    case 'auto':
      break
    default:
      throw new Error(`save is auto, always or never, not "${input}"`)
  }
  if (run.event === 'pull_request') {
    return 'delta'
  }
  const onDefaultBranch =
    run.defaultBranch !== undefined && run.ref === `refs/heads/${run.defaultBranch}`
  return onDefaultBranch && trustedEvents.has(run.event) ? 'base' : 'none'
}

export interface Key {
  // The entry this run saves.
  primary: string
  // What it restores without it, the best first.
  restore: string[]
  // What the names of all its versions start with: the older ones are deleted.
  family: string
}

export interface KeyParts {
  name: string
  platform: string
  goVersion: string
  // The go.sum files, as git lists them.
  sums: string
  sha: string
  ref: string
  run: string
}

export function keys(parts: KeyParts): { modules: Key; build: Key; delta: Key } {
  if (!/^[\w.-]+$/.test(parts.name)) {
    throw new Error(`name takes letters, digits, ".", "_" and "-", not "${parts.name}"`)
  }
  const sums = createHash('sha256').update(parts.sums).digest('hex').slice(0, 16)
  const modules = `go-modules-${parts.platform}-`
  const build = `go-build-${parts.name}-${parts.platform}-`
  const delta = `go-delta-${parts.name}-${parts.platform}-${parts.ref}-`
  // Another version of Go reuses nothing of a build cache.
  const version = `${build}${parts.goVersion}-`
  return {
    modules: { primary: modules + sums, restore: [modules], family: modules },
    build: {
      primary: `${version}${sums}-${parts.sha}`,
      restore: [`${version}${sums}-`, version],
      family: build,
    },
    delta: {
      primary: `${delta}${parts.goVersion}-${parts.run}`,
      restore: [`${delta}${parts.goVersion}-`],
      family: delta,
    },
  }
}
