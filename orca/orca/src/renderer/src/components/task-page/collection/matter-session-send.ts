import { setStructuredSessionSelectionOption } from '@/lib/agent-session/launch/structured-agent-session-launch-options'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type {
  AgentSessionHistoryResult,
  AgentSessionMutationResult,
  AgentSessionSendResult
} from '../../../../../shared/agent-session/agent-session-wire'
import { createStructuredAgentSessionOperationId } from '../../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { structuredAgentSessionMessageSendMutation } from '../../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { structuredAgentSessionBlocksTooLarge } from '../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-message-params'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type MatterSessionOptions = {
  modelId?: string
  effortOptionKey?: string
  effortValue?: string
}

async function readSessionFence(target: RuntimeClientTarget, sessionId: string): Promise<number> {
  const history = await callStructuredAgentSession<AgentSessionHistoryResult>(
    target,
    'agentSession.history',
    { sessionId, direction: 'tail', limit: 1 }
  )
  const fence = history.page.fence ?? (!history.ok ? history.fence : undefined)
  return typeof fence === 'number' ? fence : 0
}

async function applySessionOption(
  target: RuntimeClientTarget,
  sessionId: string,
  fence: number,
  key: string,
  value: string,
  label: string
): Promise<void> {
  const outcome = await setStructuredSessionSelectionOption(target, sessionId, fence, key, value)
  if (outcome.kind === 'refused') {
    const detail = outcome.failure && 'code' in outcome.failure ? `（${outcome.failure.code}）` : ''
    throw new Error(`设置${label}失败${detail}`)
  }
  if (outcome.kind === 'unknown') {
    const detail = outcome.failure && 'code' in outcome.failure ? `（${outcome.failure.code}）` : ''
    throw new Error(`设置${label}未确认，请稍后重试${detail}`)
  }
}

export async function sendMatterToStructuredSession(
  input: MatterSessionOptions & { target: RuntimeClientTarget; sessionId: string; text: string }
): Promise<void> {
  assertMatterMessageSize(input.text)
  const blocks = [{ type: 'text' as const, text: input.text }]
  const { target, sessionId } = input
  const fence = await readSessionFence(target, sessionId)
  if (input.modelId) {
    await applySessionOption(target, sessionId, fence, 'model', input.modelId, '模型')
  }
  if (input.effortOptionKey && input.effortValue) {
    await applySessionOption(
      target,
      sessionId,
      fence,
      input.effortOptionKey,
      input.effortValue,
      '推理强度'
    )
  }
  const sendParams = structuredAgentSessionMessageSendMutation({
    sessionId,
    clientOperationId: createStructuredAgentSessionOperationId(createBrowserUuid),
    expectedRuntimeFence: fence,
    body: {
      kind: 'message',
      role: 'user',
      blocks
    },
    delivery: 'queue-if-active'
  })
  const answer = await callStructuredAgentSession<
    AgentSessionMutationResult<AgentSessionSendResult>
  >(target, 'agentSession.send', sendParams)
  if (!answer.ok) {
    throw new Error(answer.refusal.message || '发送到 Agent 会话失败')
  }
}

export function assertMatterMessageSize(text: string): void {
  if (structuredAgentSessionBlocksTooLarge([{ type: 'text', text }])) {
    throw new Error('发送内容超过单条消息上限（256 KB），请取消勾选部分消息后重试')
  }
}
