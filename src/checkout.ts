import { utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { run } from './run.ts'

interface Entry {
  mode: string
  id: string
  path: string
}

export class Checkout {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  // In a container the checkout belongs to another user, and git refuses it without `safe.directory`.
  private git(...args: string[]): Promise<string> {
    return run('git', ['-c', 'safe.directory=*', ...args], this.root)
  }

  // Both listings print `<mode> <word> <word>\t<path>`, with the object id in another place.
  private async entries(idField: 1 | 2, ...args: string[]): Promise<Entry[]> {
    return (await this.git(...args))
      .split('\0')
      .filter((line) => line !== '')
      .map((line) => {
        const tab = line.indexOf('\t')
        const fields = line.slice(0, tab).split(' ')
        return { mode: fields[0] ?? '', id: fields[idField] ?? '', path: line.slice(tab + 1) }
      })
  }

  private files(...patterns: string[]): Promise<Entry[]> {
    return this.entries(1, 'ls-files', '--stage', '-z', '--', ...patterns)
  }

  // The go.sum files with the ids of their content.
  async sums(): Promise<string> {
    return (await this.files(':(glob)**/go.sum')).map(({ id, path }) => `${id} ${path}\n`).join('')
  }

  async goMods(): Promise<string[]> {
    return (await this.files(':(glob)**/go.mod')).map(({ path }) => join(this.root, path))
  }

  // Dates every tracked file and directory by its content. `go test` reuses a result only while the
  // files the test opened keep their size and modification time, and a checkout dates them all to its
  // own start. A date by the last commit would need the whole history, which a checkout does not fetch.
  async date(): Promise<number> {
    // Not a submodule nor a symbolic link, whose time is that of its target.
    const files = (await this.files()).filter(({ mode }) => mode.startsWith('100'))
    await Promise.all(files.map((file) => this.touch(file)))
    // A test that lists a directory reads its time too.
    const directories = await this.entries(2, 'ls-tree', '-r', '-d', '-z', 'HEAD')
    const root = (await this.git('rev-parse', 'HEAD^{tree}')).trim()
    await Promise.all([...directories, { id: root, path: '.' }].map((dir) => this.touch(dir)))
    return files.length
  }

  // 2001 and the first seven digits of the id in seconds, a spread of eight years.
  private async touch({ id, path }: Pick<Entry, 'id' | 'path'>): Promise<void> {
    const time = Date.UTC(2001, 0, 1) / 1000 + Number.parseInt(id.slice(0, 7), 16)
    try {
      await utimes(join(this.root, path), time, time)
    } catch (error) {
      // A file outside a sparse checkout.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }
}
