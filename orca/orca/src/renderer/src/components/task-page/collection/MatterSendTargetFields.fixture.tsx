import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Button } from '@/components/ui/button'
import {
  MatterSendTargetFields,
  DISPATCH_DEFAULT_VALUE,
  DISPATCH_GROUP_MAIN_ROOM,
  type DispatchSessionMode,
  type DispatchTargetKind
} from './MatterSendTargetFields'
import { MatterSendContentFields } from './MatterSendContentFields'
import type { MatterAgentTarget } from './use-matter-agent-target'
import type { LightweightAgent } from '../../../../../shared/agent-session/lightweight-agents'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'

const bots: Bot[] = []
const groups: BotGroup[] = []

function AgentDispatchFixture({ existing = false }: { existing?: boolean }): React.JSX.Element {
  const [targetKind, setTargetKind] = useState<DispatchTargetKind>('agent')
  const [agent, setAgent] = useState<LightweightAgent>('codex')
  const [sessionMode, setSessionMode] = useState<DispatchSessionMode>(existing ? 'existing' : 'new')
  const [model, setModel] = useState(DISPATCH_DEFAULT_VALUE)
  const [effort, setEffort] = useState(DISPATCH_DEFAULT_VALUE)
  const [includeBody, setIncludeBody] = useState(true)
  const [includeMessages, setIncludeMessages] = useState(true)
  const [extra, setExtra] = useState('请先定位原因，再给出最小修复方案。')
  const chat = {
    agent,
    sessionId: `${agent}-existing`,
    workspaceId: `folder:agent-chat:${agent}:sample`,
    title: 'EvoBase 定时任务排查',
    lastActiveAt: 1796350000000
  }
  const agentTarget: MatterAgentTarget = {
    agent,
    setAgent,
    chats: [chat],
    activeChat: chat,
    setChatId: () => {},
    modelTarget: { agent, hostId: 'local' },
    failed: false,
    loading: false,
    refresh: async () => {}
  }
  return (
    <section className="mx-auto flex w-full max-w-[580px] flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-floating">
      <header className="space-y-2 border-b border-border px-6 py-4">
        <h2 className="text-base font-semibold">发送给 Agent 执行</h2>
        <p className="text-xs text-muted-foreground">
          将邮件「EvoBase 定时任务巡检」发送给 Agent，并记录关联会话。
        </p>
      </header>
      <div className="space-y-5 px-6 py-4">
        <MatterSendTargetFields
          bots={bots}
          groups={groups}
          targetKind={targetKind}
          agentTarget={agentTarget}
          onAgentChange={(next) => {
            setAgent(next)
            setModel(DISPATCH_DEFAULT_VALUE)
            setEffort(DISPATCH_DEFAULT_VALUE)
          }}
          selectedBot={null}
          selectedGroup={null}
          groupMembers={[]}
          modelOptions={{
            models: [
              { id: 'gpt-6.2', label: 'GPT-6.2' },
              { id: 'gpt-6.1', label: 'GPT-6.1' }
            ],
            defaultModelLabel: 'GPT-6.2',
            effortOptionKey: 'reasoningEffort',
            effortChoices: [
              { value: 'high', label: 'High' },
              { value: 'xhigh', label: 'Extra High' }
            ],
            defaultEffortLabel: 'High',
            loading: false
          }}
          modelSelection={model}
          effortSelection={effort}
          mentionBotName={DISPATCH_DEFAULT_VALUE}
          sessionMode={sessionMode}
          existingBotChats={[]}
          activeExistingBotChat={null}
          chatTreeLoading={false}
          existingGroupRoomId={DISPATCH_GROUP_MAIN_ROOM}
          onTargetKindChange={setTargetKind}
          onBotChange={() => {}}
          onGroupChange={() => {}}
          onModelChange={setModel}
          onEffortChange={setEffort}
          onMentionChange={() => {}}
          onSessionModeChange={setSessionMode}
          onExistingBotChatChange={() => {}}
          onExistingGroupRoomChange={() => {}}
        />
        <MatterSendContentFields
          sourceCount={1}
          includeBody={includeBody}
          includeMessages={includeMessages}
          extraInstruction={extra}
          onIncludeBody={setIncludeBody}
          onIncludeMessages={setIncludeMessages}
          onExtraInstruction={setExtra}
          composed={{ text: `邮件正文与来源消息\n${extra}` }}
        />
      </div>
      <footer className="flex items-center justify-end gap-2 border-t border-border px-6 py-3.5">
        <Button variant="ghost" size="sm">
          取消
        </Button>
        <Button size="sm">发送执行</Button>
      </footer>
    </section>
  )
}

export const newAgent = defineFixture({ width: 640, render: () => <AgentDispatchFixture /> })
export const existingAgent = defineFixture({
  width: 640,
  render: () => <AgentDispatchFixture existing />
})
