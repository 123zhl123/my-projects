import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawnProcess } from '@orca/process-host'
import {
  DEFAULT_GEMINI_TASK_MODEL,
  jsonRecord,
  type GeminiTaskModel
} from '../../shared/gemini-task/task-directory'
import { DeliveryNotAttemptedError } from '../../shared/gemini-task/task-runner'

export function geminiTaskHelper(): string {
  if (process.platform !== 'darwin') {
    throw new Error('Gemini desktop Task workers require macOS on the execution host')
  }
  const binary = 'orca-gemini-task-macos'
  const candidates = [
    process.env.ORCA_GEMINI_TASK_MACOS_HELPER,
    path.join(process.resourcesPath ?? '', 'Orca Computer Use.app', 'Contents', 'MacOS', binary),
    path.join(process.cwd(), 'native/computer-use-macos/.build/release', binary),
    path.resolve(__dirname, '../../native/computer-use-macos/.build/release', binary)
  ]
  const found = candidates.find((candidate) => candidate && existsSync(candidate))
  if (!found) {
    throw new Error('Build/install the Gemini Task native helper before starting this worker')
  }
  return found
}

export async function sendGeminiTask(
  helper: string,
  taskTitle: string,
  folderName: string,
  text: string,
  operation: 'send' | 'cancel' = 'send',
  allowForeground = false,
  model: GeminiTaskModel = DEFAULT_GEMINI_TASK_MODEL
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawnProcess({
      program: helper,
      args: [operation],
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let failureReason: Error | undefined
    const timer = setTimeout(() => {
      failureReason = new Error('Native delivery acknowledgement timed out; do not resend')
      child.kill('SIGKILL')
    }, 30_000)
    let stderr = ''
    child.stdout?.resume()
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.once('error', (error) => {
      failureReason = error
    })
    child.stdin?.once('error', (error) => {
      failureReason = error
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (failureReason) {
        reject(failureReason)
        return
      }
      if (code === 0) {
        resolve()
        return
      }
      try {
        const failure = jsonRecord(JSON.parse(stderr))
        if (failure.code === 'not_sent') {
          reject(new DeliveryNotAttemptedError(String(failure.message)))
          return
        }
      } catch {}
      reject(new Error(stderr || `Gemini Task adapter exited ${code}`))
    })
    child.stdin?.end(
      JSON.stringify({
        windowTitle: `Gemini - ${taskTitle}`,
        folderName,
        text,
        model,
        allowForeground: String(allowForeground)
      })
    )
  })
}
