import { afterEach, expect, it, vi } from 'vitest'
import { deleteOlder } from '../src/entries.ts'

const repository = {
  api: 'https://api.example.com',
  name: 'o/r',
  ref: 'refs/heads/main',
  token: 't',
}
afterEach(() => vi.unstubAllGlobals())

it('keeps the entry just saved and the newest before it', async () => {
  const deleted: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') {
      deleted.push(url)
      return new Response(null, { status: url.endsWith('/1') ? 404 : 204 })
    }
    const query = new URL(url).searchParams
    expect(query.get('key')).toBe('go-build-test-')
    expect(query.get('ref')).toBe('refs/heads/main')
    return Response.json({
      actions_caches: [4, 3, 2, 1].map((id) => ({ id, key: `go-build-test-${id}` })),
    })
  })
  expect(await deleteOlder(repository, 'go-build-test-', 'go-build-test-4', 1)).toBe(2)
  expect(deleted).toEqual(
    [2, 1].map((id) => `https://api.example.com/repos/o/r/actions/caches/${id}`),
  )
})

it('says so when the token may not', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }))
  await expect(deleteOlder(repository, 'f', 's', 1)).rejects.toThrow('403')
})
