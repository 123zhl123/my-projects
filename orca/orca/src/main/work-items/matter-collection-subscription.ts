import { spawnProcess } from '@orca/process-host'
import { createInterface } from 'node:readline'
import { resolveMatterDwsCommand } from './matter-collection-dws'

export async function subscribeMatterMentions(
  profile: string,
  onMessage: (value: unknown) => void,
  onStatus: (status: string) => void,
  onClose: () => void
): Promise<() => void> {
  const executable = await resolveMatterDwsCommand()
  if (!executable) {
    throw new Error('未找到 DWS，请先安装并登录')
  }
  const child = spawnProcess({
    program: executable,
    args: [
      '--profile',
      profile,
      'event',
      'consume',
      'user_im_message_receive_at',
      '--flatten',
      '-f',
      'ndjson'
    ],
    stdio: ['pipe', 'pipe', 'pipe']
  })
  let stopped = false
  let lineBytes = 0
  const lines = createInterface({ input: child.stdout! })
  lines.on('line', (line) => {
    try {
      onMessage(JSON.parse(line))
    } catch (error) {
      onStatus(error instanceof Error ? error.message : '实时消息解析失败')
    }
    lineBytes = 0
  })
  child.stdout?.on('data', (chunk) => {
    lineBytes += chunk.length
    if (lineBytes > 2 * 1024 * 1024) {
      onStatus('实时消息过长，正在重连')
      child.kill('SIGTERM')
    }
  })
  const errors = createInterface({ input: child.stderr! })
  errors.on('line', (line) => {
    if (line.includes('[event] ready')) {
      onStatus('监听中')
    } else if (/error|失败|expired|未授权|未登录/i.test(line)) {
      onStatus('实时连接异常，请检查 DWS 登录与权限')
    }
  })
  for (const stream of [child.stdin, child.stdout, child.stderr]) {
    stream?.on('error', () => {
      if (!stopped) {
        onStatus('DWS 连接中断')
      }
    })
  }
  child.on('error', () => onStatus('DWS 无法启动'))
  child.once('close', () => {
    lines.close()
    errors.close()
    if (!stopped) {
      onStatus('连接断开，等待重连')
      onClose()
    }
  })
  const readyTimeout = setTimeout(() => {
    onStatus('连接超时，等待重连')
    child.kill('SIGTERM')
  }, 45000)
  readyTimeout.unref()
  errors.on('line', (line) => {
    if (line.includes('[event] ready')) {
      clearTimeout(readyTimeout)
    }
  })
  return () => {
    stopped = true
    clearTimeout(readyTimeout)
    child.stdin?.end()
    child.kill('SIGTERM')
  }
}

export class MatterMentionMonitor {
  private close: (() => void) | null = null
  private generation = 0
  private connecting = false

  constructor(
    private readonly onMessage: (value: unknown) => void,
    private readonly onStatus: (status: string) => void
  ) {}

  ensure(profile: string): void {
    if (!this.close && !this.connecting) {
      void this.connect(profile)
    }
  }

  stop(): void {
    this.generation++
    this.close?.()
    this.close = null
  }

  private async connect(profile: string): Promise<void> {
    this.connecting = true
    const generation = ++this.generation
    this.onStatus('正在连接')
    try {
      let closed = false
      const close = await subscribeMatterMentions(
        profile,
        (value) => {
          if (generation === this.generation) {
            this.onMessage(value)
          }
        },
        (status) => {
          if (generation === this.generation) {
            this.onStatus(status)
          }
        },
        () => {
          closed = true
          if (generation === this.generation) {
            this.close = null
          }
        }
      )
      if (generation !== this.generation || closed) {
        close()
      } else {
        this.close = close
      }
    } catch (error) {
      if (generation === this.generation) {
        this.onStatus(error instanceof Error ? error.message : '实时连接失败')
      }
    } finally {
      this.connecting = false
    }
  }
}
