import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { complete, downloads } from '../src/modules.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'modules-'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  // Go unpacks modules read-only.
  execFileSync('chmod', ['-R', 'u+w', dir])
  rmSync(dir, { recursive: true, force: true })
})

it('saves all a build needs, and no archive of another module', async () => {
  const modCache = join(dir, 'mod')
  const stale = join(downloads(modCache), 'example.com/old/@v/v1.0.0.zip')
  mkdirSync(join(stale, '..'), { recursive: true })
  writeFileSync(stale, '')
  vi.stubEnv('GOMODCACHE', modCache)
  await complete(modCache, [join(import.meta.dirname, '../example/go.mod')])
  expect(existsSync(stale)).toBe(false)

  // A runner that restored `cache/download` alone.
  const restored = join(dir, 'restored')
  cpSync(downloads(modCache), downloads(restored), { recursive: true })
  execFileSync('go', ['build', './...'], {
    cwd: join(import.meta.dirname, '../example'),
    env: { ...process.env, GOMODCACHE: restored, GOPROXY: 'off', GOFLAGS: '-mod=readonly' },
  })
  expect(readdirSync(restored)).toContain('golang.org')
})
