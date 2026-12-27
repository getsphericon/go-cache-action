// The download half of the module cache, `cache/download`: the archives of the modules. Go unpacks an
// archive when a build first needs the module, so the unpacked copy, several times larger, is not cached.
import { readdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { run } from './run.ts'

export function downloads(modCache: string): string {
  return join(modCache, 'cache', 'download')
}

// Downloads every module of every go.mod, so that the entry is the same whichever job saves it, and
// deletes the archives of the modules no go.mod names any more.
export async function complete(modCache: string, goMods: string[]): Promise<void> {
  const wanted = new Set<string>()
  for (const goMod of goMods) {
    for (const zip of archives(await run('go', ['mod', 'download', '-json'], dirname(goMod)))) {
      wanted.add(resolve(zip))
    }
  }
  const root = downloads(modCache)
  const files = await readdir(root, { recursive: true })
  await Promise.all(
    files
      .filter((file) => file.endsWith('.zip'))
      .map((file) => resolve(root, file))
      .filter((file) => !wanted.has(file))
      .map((file) => rm(file)),
  )
}

// `go mod download -json` prints one object after another, indented by a tab.
export function archives(output: string): string[] {
  return [...output.matchAll(/^\t"Zip": (".*?"),?$/gm)].map(
    ([, path]) => JSON.parse(path ?? '""') as string,
  )
}
