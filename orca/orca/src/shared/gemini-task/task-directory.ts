import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, lstat, writeFile, realpath } from 'node:fs/promises'
import path from 'node:path'

export type Status =
  | 'queued'
  | 'dispatching'
  | 'submitted'
  | 'uncertain'
  | 'timed_out'
  | 'succeeded'
  | 'failed'
  | 'blocked'
export type GeminiTaskModel = string
export const DEFAULT_GEMINI_TASK_MODEL = 'carbon'

export function normalizeGeminiTaskModel(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 120 || /[\r\n\0]/.test(trimmed)) {
    return undefined
  }
  return trimmed
}

export function isGeminiTaskModel(value: unknown): value is string {
  return normalizeGeminiTaskModel(value) !== undefined
}

export function geminiTaskModelLabel(model: string): string {
  const normalized = normalizeGeminiTaskModel(model) ?? DEFAULT_GEMINI_TASK_MODEL
  return normalized.toLowerCase() === 'current' ? 'current model' : normalized
}

export type Job = {
  version: 1
  id: string
  nonce: string
  taskTitle: string
  model: GeminiTaskModel
  effort: 'high'
  instruction: string
  createdAt: string
}
export type Result = {
  version: 1
  id: string
  nonce: string
  status: 'succeeded' | 'failed' | 'blocked'
  summary: string
}
export type State = {
  status: Status
  updatedAt: string
  detail?: string
}

export function jsonRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Expected JSON object')
  }
  return Object.fromEntries(Object.entries(value))
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code
}

export function validId(id: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id)) {
    throw new Error('Invalid job id')
  }
  return id
}

export async function rootDirectory(root: string): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 })
  return realpath(root)
}

export async function jobDirectory(root: string, id: string): Promise<string> {
  const base = await rootDirectory(root)
  const dir = path.join(base, 'jobs', validId(id))
  if ((await realpath(dir)) !== dir) {
    throw new Error('Symlinked job directory refused')
  }
  return dir
}

export async function atomicJson(file: string, value: unknown): Promise<void> {
  const temp = `${file}.${randomUUID()}.tmp`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  await rename(temp, file)
}

export async function readJson(file: string): Promise<unknown> {
  const info = await lstat(file)
  if (!info.isFile() || info.isSymbolicLink() || info.size > 1024 * 1024) {
    throw new Error('Expected regular JSON file under 1 MiB')
  }
  const value: unknown = JSON.parse(await readFile(file, 'utf8'))
  return value
}

export async function createJob(
  root: string,
  instruction: string,
  taskTitle: string,
  id: string = randomUUID(),
  model: GeminiTaskModel = DEFAULT_GEMINI_TASK_MODEL
): Promise<Job> {
  const normalizedModel = normalizeGeminiTaskModel(model)
  if (!instruction.trim() || !taskTitle.trim() || !normalizedModel) {
    throw new Error('Instruction, task title and model are required')
  }
  const base = await rootDirectory(root)
  const binding = path.join(base, 'session.json')
  try {
    await writeFile(binding, JSON.stringify({ taskTitle, model: normalizedModel, effort: 'high' }), {
      flag: 'wx',
      mode: 0o600
    })
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST')) {
      throw error
    }
    const session = jsonRecord(await readJson(binding))
    if (session.taskTitle !== taskTitle) {
      throw new Error('Shared directory is bound to another Task session')
    }
  }
  const jobs = path.join(base, 'jobs')
  await mkdir(jobs, { recursive: true, mode: 0o700 })
  if ((await realpath(jobs)) !== jobs) {
    throw new Error('Symlinked jobs directory refused')
  }
  const dir = path.join(jobs, validId(id))
  await mkdir(dir, { mode: 0o700 })
  const job: Job = {
    version: 1,
    id,
    nonce: randomUUID(),
    taskTitle,
    model: normalizedModel,
    effort: 'high',
    instruction,
    createdAt: new Date().toISOString()
  }
  await atomicJson(path.join(dir, 'request.json'), job)
  await setState(dir, 'queued')
  return job
}

export async function loadJob(dir: string): Promise<Job> {
  const raw = jsonRecord(await readJson(path.join(dir, 'request.json')))
  const model = normalizeGeminiTaskModel(raw.model)
  if (
    raw.version !== 1 ||
    typeof raw.id !== 'string' ||
    typeof raw.nonce !== 'string' ||
    typeof raw.taskTitle !== 'string' ||
    !model ||
    raw.effort !== 'high' ||
    typeof raw.instruction !== 'string' ||
    typeof raw.createdAt !== 'string'
  ) {
    throw new Error('Invalid request')
  }
  validId(raw.id)
  if (path.basename(dir) !== raw.id) {
    throw new Error('Request identity mismatch')
  }
  return {
    version: 1,
    id: raw.id,
    nonce: raw.nonce,
    taskTitle: raw.taskTitle,
    model,
    effort: raw.effort,
    instruction: raw.instruction,
    createdAt: raw.createdAt
  }
}

export async function resultFor(dir: string, job: Job): Promise<Result | undefined> {
  let raw: Record<string, unknown>
  try {
    raw = jsonRecord(await readJson(path.join(dir, 'result.json')))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return undefined
    }
    throw error
  }
  if (
    raw.version !== 1 ||
    raw.id !== job.id ||
    raw.nonce !== job.nonce ||
    (raw.status !== 'succeeded' && raw.status !== 'failed' && raw.status !== 'blocked') ||
    typeof raw.summary !== 'string'
  ) {
    throw new Error('Invalid or stale result')
  }
  return { version: 1, id: job.id, nonce: job.nonce, status: raw.status, summary: raw.summary }
}

export async function setState(dir: string, status: Status, detail?: string): Promise<State> {
  const state: State = {
    status,
    updatedAt: new Date().toISOString(),
    ...(detail ? { detail } : {})
  }
  await atomicJson(path.join(dir, 'state.json'), state)
  return state
}

export function pickupPrompt(dir: string): string {
  return `仅执行一次领单，不等待未来工单。读取已关联文件夹中的 ${path.join(dir, 'request.json')}，执行 instruction。仅在关联文件夹内工作；缺少输入或权限时返回 blocked，不猜测输入。完成后写 ${path.join(dir, 'result.json.tmp')}，再原子重命名为 result.json。JSON 格式为 {"version":1,"id":"复制 request.id","nonce":"复制 request.nonce","status":"succeeded 或 failed 或 blocked","summary":"结果或阻塞原因"}。id、nonce 必须逐字复制，status 必须为三个值之一。不要修改 request.json、state.json 或其他工单。`
}
