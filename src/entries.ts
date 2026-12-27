// The entries of the repository's cache, through GitHub's API: the toolkit cannot delete one.
export interface Repository {
  api: string
  name: string
  ref: string
  token: string
}

// Deletes the entries of a family on this ref but the one just saved and the newest `keep` before it.
export async function deleteOlder(
  repository: Repository,
  family: string,
  saved: string,
  keep: number,
): Promise<number> {
  const url = `${repository.api}/repos/${repository.name}/actions/caches`
  const headers = {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${repository.token}`,
  }
  const query = new URLSearchParams({
    key: family,
    ref: repository.ref,
    sort: 'created_at',
    direction: 'desc',
    per_page: '100',
  })
  const response = await fetch(`${url}?${query}`, { headers })
  if (!response.ok) {
    throw new Error(`listing the entries answered ${response.status}`)
  }
  const { actions_caches: entries } = (await response.json()) as {
    actions_caches: { id: number; key: string }[]
  }
  const old = entries.filter(({ key }) => key !== saved).slice(keep)
  for (const { id } of old) {
    const { ok, status } = await fetch(`${url}/${id}`, { method: 'DELETE', headers })
    // 404: another run has deleted it.
    if (!ok && status !== 404) {
      throw new Error(`deleting an entry answered ${status}`)
    }
  }
  return old.length
}
