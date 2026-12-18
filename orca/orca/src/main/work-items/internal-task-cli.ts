import { runProcess } from '@orca/process-host'
import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'

export async function runInternalTaskCli(
  program: 'dima' | 'antcode',
  args: string[]
): Promise<unknown> {
  const executable = await resolveCommandOnLocalPath(program)
  if (!executable) {
    throw new Error(`未安装 ${program} CLI，请安装并登录后重试`)
  }
  const result = await runProcess({
    program: executable,
    args,
    timeoutMs: 45_000,
    maxOutputBytes: 16 * 1024 * 1024,
    killOnOutputLimit: true
  })
  if (result.timedOut) {
    throw new Error(`${program} 读取超时，请重试`)
  }
  if (result.code !== 0) {
    throw new Error(
      `${program} 读取失败：${result.stderr.trim().slice(0, 800) || '请检查 CLI 登录状态'}`
    )
  }
  try {
    return JSON.parse(result.stdout)
  } catch {
    throw new Error(`${program} 返回内容不完整或不是 JSON，请重试`)
  }
}
