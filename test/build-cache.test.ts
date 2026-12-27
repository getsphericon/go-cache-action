import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { age, drop, linkInto, list, moveInto, used } from '../src/build-cache.ts'

let dir: string
let cache: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'go-cache-'))
  cache = join(dir, 'cache')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function build(source: string): void {
  const module = join(dir, 'module')
  mkdirSync(module, { recursive: true })
  writeFileSync(join(module, 'go.mod'), 'module example.com/m\n\ngo 1.27.0\n')
  writeFileSync(join(module, 'm.go'), source)
  execFileSync('go', ['build', './...'], {
    cwd: module,
    env: { ...process.env, GOCACHE: cache, GOFLAGS: '' },
  })
}

// Imports a package, which the second build reads from the cache.
const source = (n: number) =>
  `package m\n\nimport "unicode/utf8"\n\nfunc A() int { return utf8.UTFMax + ${n} }\n`

function entry(root: string, name: string, content = name): void {
  mkdirSync(join(root, name, '..'), { recursive: true })
  writeFileSync(join(root, name), content)
}

it('tells what Go used from what it did not', async () => {
  build(source(1))
  const first = await list(cache)
  entry(cache, '00/unused-d')
  const aged = Date.now()
  await age(cache, aged)

  build(source(2))
  const now = await used(cache, aged)

  expect(now).not.toContain('00/unused-d')
  // Built by the second run, and read by it from the first.
  expect(now.some((name) => !first.includes(name))).toBe(true)
  expect(now.some((name) => first.includes(name))).toBe(true)
})

it('has no entries without a cache', async () => {
  expect(await list(cache)).toEqual([])
  await age(cache)
})

it("leaves Go's own files alone", async () => {
  entry(cache, 'README')
  entry(cache, 'trim.txt')
  entry(cache, 'ab/ab1-a')
  expect(await list(cache)).toEqual(['ab/ab1-a'])
  await drop(cache, ['ab/ab1-a'])
  expect(existsSync(join(cache, 'trim.txt'))).toBe(true)
  expect(await list(cache)).toEqual([])
})

it('carries entries over in a delta, files and directories', async () => {
  const delta = join(dir, 'delta')
  entry(cache, 'ab/ab1-a')
  entry(cache, 'cd/cd1-d/tool', 'new')
  entry(cache, 'ef/ef1-d')
  await linkInto(delta, cache, ['ab/ab1-a', 'cd/cd1-d'])
  expect(await list(cache)).toHaveLength(3)

  const next = join(dir, 'next')
  entry(next, 'cd/cd1-d/tool', 'old')
  expect(await moveInto(next, delta)).toEqual(['ab/ab1-a', 'cd/cd1-d'])
  expect(await list(next)).toEqual(['ab/ab1-a', 'cd/cd1-d'])
  expect(readFileSync(join(next, 'cd/cd1-d/tool'), 'utf8')).toBe('new')
  expect(existsSync(delta)).toBe(false)
})
