import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

export const DEFAULT_LIGHTWEIGHT_AGENT_DIRECTORY = join(homedir(), 'my-projects')

export async function resolveLightweightAgentDirectory(
  directory?: string | null,
  defaults = { directory: DEFAULT_LIGHTWEIGHT_AGENT_DIRECTORY, home: homedir() }
): Promise<string> {
  if (directory) {
    if (!isAbsolute(directory) || !(await isDirectory(directory))) {
      throw new Error('工作目录不存在或无法访问，请重新选择。')
    }
    return directory
  }
  return (await isDirectory(defaults.directory)) ? defaults.directory : defaults.home
}

async function isDirectory(directory: string): Promise<boolean> {
  return stat(directory).then(
    (entry) => entry.isDirectory(),
    () => false
  )
}
