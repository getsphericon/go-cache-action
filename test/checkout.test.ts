import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Checkout } from '../src/checkout.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'checkout-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function repository(name: string, files: Record<string, string>): string {
  const root = join(dir, name)
  mkdirSync(root)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: root,
    })
  git('init', '-q')
  git('add', '.')
  git('commit', '-q', '--no-verify', '-m', 'files')
  return root
}

const time = (root: string, path: string) => statSync(join(root, path)).mtimeMs

it('dates the same content alike and other content otherwise', async () => {
  const one = repository('one', { 'a/x.txt': 'x', 'b/y.txt': 'y' })
  const two = repository('two', { 'a/x.txt': 'x', 'b/y.txt': 'changed' })
  expect(await new Checkout(one).date()).toBe(2)
  await new Checkout(two).date()

  for (const path of ['a', 'a/x.txt']) {
    expect(time(one, path)).toBe(time(two, path))
  }
  for (const path of ['.', 'b', 'b/y.txt']) {
    expect(time(one, path)).not.toBe(time(two, path))
  }
})

it('finds the go.mod and go.sum files of every module', async () => {
  const root = repository('modules', {
    'go.mod': 'module a',
    'go.sum': 'a',
    'tools/go.mod': 'module b',
    'tools/go.sum': 'b',
    'notgo.sum': 'c',
  })
  const checkout = new Checkout(root)
  expect(await checkout.goMods()).toEqual([join(root, 'go.mod'), join(root, 'tools/go.mod')])
  const sums = await checkout.sums()
  expect(sums).toContain(' go.sum\n')
  expect(sums).toContain(' tools/go.sum\n')
  expect(sums).not.toContain('notgo.sum')
})
