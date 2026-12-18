import path from 'node:path'
import { homedir } from 'node:os'
import { realpath, stat } from 'node:fs/promises'
import { z } from 'zod'
import { readJson } from './task-directory'

const name = z.string().trim().min(1)
const registry = z.array(
  z
    .object({
      id: name.regex(/^[a-zA-Z0-9_-]+$/),
      taskTitle: name,
      folderName: name,
      rootPath: name,
      spoolRoot: name,
      tags: z.array(name).optional(),
      note: z.string().optional()
    })
    .strict()
)
export type TaskSlot = z.infer<typeof registry>[number]
export type TaskBinding = Pick<TaskSlot, 'taskTitle' | 'folderName' | 'spoolRoot'> &
  Partial<Pick<TaskSlot, 'id' | 'rootPath'>>

export async function directory(value: string): Promise<string> {
  if (!path.isAbsolute(value) || !(await stat(value)).isDirectory()) {
    throw new Error(`Expected existing absolute directory: ${value}`)
  }
  return realpath(value)
}

function contains(root: string, target: string): boolean {
  const relative = path.relative(root, target)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

export async function loadSlots(home = homedir()): Promise<TaskSlot[]> {
  const file = path.join(home, '.orca', 'gemini-task-slots.json')
  const slots = registry.parse(await readJson(file))
  const expand = (value: string) =>
    value === '~' || value.startsWith('~/') ? path.join(home, value.slice(2)) : value
  const roots = ['~/my-projects', '~/Desktop', '~/'].map((root) => path.resolve(expand(root)))
  const resolved = await Promise.all(
    slots.map(async (slot) => {
      const requested = expand(slot.rootPath)
      const preset = path.isAbsolute(requested) && roots.includes(path.resolve(requested))
      if (!preset) {
        throw new Error(`Unknown Gemini root: ${slot.rootPath}`)
      }
      const rootPath = await directory(requested)
      const spoolRoot = await directory(expand(slot.spoolRoot))
      if (rootPath === spoolRoot || !contains(rootPath, spoolRoot)) {
        throw new Error('Spool must be inside its authorized root')
      }
      return { ...slot, rootPath, spoolRoot }
    })
  )
  for (const field of ['id', 'taskTitle', 'spoolRoot'] as const) {
    if (new Set(resolved.map((slot) => slot[field])).size !== slots.length) {
      throw new Error(`Duplicate Gemini slot ${field}`)
    }
  }
  return resolved
}

export async function routeSlots(
  slots: TaskBinding[],
  workspace: string,
  id?: string
): Promise<TaskBinding[]> {
  const target = await directory(workspace)
  const matches = slots.filter(
    (slot) => (!id || slot.id === id) && (!slot.rootPath || contains(slot.rootPath, target))
  )
  const longest = Math.max(...matches.map((slot) => slot.rootPath?.length ?? 0))
  if (!matches.length) {
    throw new Error(`No authorized Gemini Task slot for ${target} ${id ?? ''}`)
  }
  return matches.filter((slot) => (slot.rootPath?.length ?? 0) === longest)
}

export async function verifyBinding(slot: TaskBinding, workspace: string): Promise<void> {
  if (
    (await directory(workspace)) !== workspace ||
    (await directory(slot.spoolRoot)) !== slot.spoolRoot
  ) {
    throw new Error('Workspace or spool path changed')
  }
  await routeSlots([slot], workspace)
}
