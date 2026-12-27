import { describe, expect, it } from 'vitest'
import { keys, whatToSave } from '../src/plan.ts'

const main = { event: 'push', ref: 'refs/heads/main', defaultBranch: 'main' }

describe('whatToSave', () => {
  it.each([
    ['a push to the default branch', main, 'auto', 'base'],
    ['a schedule', { ...main, event: 'schedule' }, 'auto', 'base'],
    ['a push to another branch', { ...main, ref: 'refs/heads/fix' }, 'auto', 'none'],
    ['a tag', { ...main, ref: 'refs/tags/v1' }, 'auto', 'none'],
    ['no default branch in the event', { ...main, defaultBranch: undefined }, 'auto', 'none'],
    [
      'a pull request',
      { ...main, event: 'pull_request', ref: 'refs/pull/1/merge' },
      'auto',
      'delta',
    ],
    // Both run on the default branch's ref and may build a fork's code.
    ['pull_request_target', { ...main, event: 'pull_request_target' }, 'auto', 'none'],
    ['workflow_run', { ...main, event: 'workflow_run' }, 'auto', 'none'],
    ['always, on any ref', { ...main, ref: 'refs/heads/fix' }, 'always', 'base'],
    ['never', main, 'never', 'none'],
  ])('%s', (_, run, input, expected) => {
    expect(whatToSave(run, input)).toBe(expected)
  })

  it('refuses another value', () => {
    expect(() => whatToSave(main, 'true')).toThrow('not "true"')
  })
})

describe('keys', () => {
  const parts = {
    name: 'test',
    platform: 'Linux-X64',
    goVersion: 'go1.27.5',
    sums: 'a go.sum\n',
    sha: 'abc',
    ref: 'refs-pull-1-merge',
    run: '7-1',
  }

  it('restores a build cache of the same Go version only, the same modules first', () => {
    const { build } = keys(parts)
    expect(build.primary.startsWith(build.restore[0] ?? '-')).toBe(true)
    expect(build.restore[1]).toBe('go-build-test-Linux-X64-go1.27.5-')
    expect(build.family).toBe('go-build-test-Linux-X64-')
  })

  it('keeps jobs whose names start alike apart', () => {
    const other = keys({ ...parts, name: 'test-1' })
    expect(other.build.primary.startsWith(keys(parts).build.family)).toBe(false)
  })

  it('shares the modules between jobs and changes them with go.sum', () => {
    expect(keys({ ...parts, name: 'lint' }).modules).toEqual(keys(parts).modules)
    expect(keys({ ...parts, sums: 'b go.sum\n' }).modules.primary).not.toBe(
      keys(parts).modules.primary,
    )
  })

  it('refuses a name a key cannot hold', () => {
    expect(() => keys({ ...parts, name: 'a,b' })).toThrow('not "a,b"')
  })
})
