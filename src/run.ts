import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execute = promisify(execFile)

export async function run(command: string, args: string[], cwd = process.cwd()): Promise<string> {
  const { stdout } = await execute(command, args, { cwd, maxBuffer: 1 << 28 })
  return stdout
}
