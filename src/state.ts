// What the first step tells the last one. The lists hold tens of thousands of entries, too many for
// GitHub's own state, which it passes in environment variables: that holds the path of a file.
import { readFile, writeFile } from 'node:fs/promises'
import * as core from '@actions/core'
import type { Key, Save } from './plan.ts'

export interface State {
  save: Save
  keys: { modules: Key; build: Key; delta: Key }
  goCache: string
  modCache: string
  // When the restored entries were dated back.
  aged: number
  modulesHit: boolean
  // The entries of the restored build cache, and those of the restored delta.
  base: string[]
  delta: string[]
}

export async function write(file: string, state: State): Promise<void> {
  await writeFile(file, JSON.stringify(state))
  core.saveState('file', file)
}

export async function read(): Promise<State | undefined> {
  const file = core.getState('file')
  return file === '' ? undefined : (JSON.parse(await readFile(file, 'utf8')) as State)
}

// Beside the build cache, on its disk, where an entry is moved or linked without a copy.
export function deltaDir(goCache: string): string {
  return `${goCache}-delta`
}
