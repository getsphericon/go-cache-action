// The directory of the Go build cache. An entry is `<hash>-a` or `<hash>-d` under the first two
// digits of the hash: a file or, for an executable `go tool` built, a directory
// (cmd/go/internal/cache). The other files there are Go's own.
import { copyFile, link, lstat, mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const hour = 60 * 60 * 1000

async function names(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  }
}

// The entries as `<two digits>/<name>`.
export async function list(cache: string): Promise<string[]> {
  const shards = (await names(cache)).filter((name) => /^[0-9a-f]{2}$/.test(name))
  const entries = await Promise.all(
    shards.map(async (shard) =>
      (await names(join(cache, shard)))
        .filter((name) => /-[ad]$/.test(name))
        .map((name) => `${shard}/${name}`),
    ),
  )
  return entries.flat().sort()
}

// Go dates an entry when it uses it, but only one dated an hour ago or more. So every entry is dated
// two hours back, and those the job uses are the ones with a later time. Not further back: Go
// deletes what was not used for five days.
export async function age(cache: string, now = Date.now()): Promise<void> {
  const time = new Date(now - 2 * hour)
  await Promise.all((await list(cache)).map((entry) => utimes(join(cache, entry), time, time)))
}

// The entries used since `age` was called at `aged`.
export async function used(cache: string, aged: number): Promise<string[]> {
  const entries = await list(cache)
  const times = await Promise.all(
    entries.map(async (entry) => (await stat(join(cache, entry))).mtimeMs),
  )
  return entries.filter((_, i) => (times[i] ?? 0) > aged - hour)
}

export async function drop(cache: string, entries: string[]): Promise<void> {
  await Promise.all(
    entries.map((entry) => rm(join(cache, entry), { recursive: true, force: true })),
  )
}

// Lays the entries out in a directory of their own, as hard links: no byte is copied.
export async function linkInto(target: string, cache: string, entries: string[]): Promise<void> {
  await rm(target, { recursive: true, force: true })
  await Promise.all(entries.map((entry) => linkTree(join(cache, entry), join(target, entry))))
}

async function linkTree(from: string, to: string): Promise<void> {
  if ((await lstat(from)).isDirectory()) {
    await mkdir(to, { recursive: true })
    await Promise.all(
      (await readdir(from)).map((name) => linkTree(join(from, name), join(to, name))),
    )
    return
  }
  await mkdir(dirname(to), { recursive: true })
  await link(from, to).catch(() => copyFile(from, to))
}

// Moves the entries of a restored delta into the cache, and returns them.
export async function moveInto(cache: string, delta: string): Promise<string[]> {
  const entries = await list(delta)
  await Promise.all(
    entries.map(async (entry) => {
      await mkdir(dirname(join(cache, entry)), { recursive: true })
      // An executable's directory cannot be renamed over one that is there.
      await rm(join(cache, entry), { recursive: true, force: true })
      await rename(join(delta, entry), join(cache, entry))
    }),
  )
  await rm(delta, { recursive: true, force: true })
  return entries
}
