export const MATTER_GENERATION_TIMEOUT_MS = 1200 * 1000

export class MatterGenerationTimeoutError extends Error {
  constructor() {
    super(`事项整理超过 ${MATTER_GENERATION_TIMEOUT_MS / 1000} 秒，原消息已保留`)
    this.name = 'MatterGenerationTimeoutError'
  }
}
