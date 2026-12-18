import { randomUUID } from 'node:crypto'
import {
  LIGHTWEIGHT_AGENT_NAMES,
  lightweightAgentOfWorkspace,
  type LightweightAgent,
  type LightweightAgentCatalog,
  type LightweightAgentChat
} from '../../shared/agent-session/lightweight-agents'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { botsGroupId } from '../bots/bot-home-workspace'
import { botsRootFolder } from '../bots/bot-home'
import { requireStructuredHost } from '../bots/bot-chat-session'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { createStructuredAgentSessionForWorktree } from '../runtime/rpc/methods/structured-sessions/creation/structured-agent-session-create'
import { resolveLightweightAgentDirectory } from './lightweight-agent-directory'
import { clearedInto } from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { agentSessionConversationView } from '../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'

export async function listLightweightAgentSessions(
  runtime: OrcaRuntimeService
): Promise<LightweightAgentCatalog> {
  const store = runtime.requireStore()
  const host = await requireStructuredHost(runtime)
  const defaultDirectory = await resolveLightweightAgentDirectory()
  const saved = store.getSettings().lightweightAgentDirectories
  const directories: Record<LightweightAgent, string> = {
    codex: saved?.codex ?? defaultDirectory,
    antigravity: saved?.antigravity ?? defaultDirectory
  }
  const chats = host.deps.store
    .listRecords()
    .flatMap((record): LightweightAgentChat[] => {
      const agent = lightweightAgentOfWorkspace(record.location.workspaceId)
      if (
        !agent ||
        record.provider !== agent ||
        record.location.workspaceKind !== 'folder' ||
        clearedInto(agentSessionConversationView(record))
      ) {
        return []
      }
      return [
        {
          agent,
          sessionId: record.sessionId,
          workspaceId: record.location.workspaceId,
          title: record.conversationName ?? LIGHTWEIGHT_AGENT_NAMES[agent],
          lastActiveAt: record.lastTurn?.at ?? record.createdAt
        }
      ]
    })
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt || a.sessionId.localeCompare(b.sessionId))
  return { chats, directories }
}

export async function createLightweightAgentSession(
  runtime: OrcaRuntimeService,
  agent: LightweightAgent
): Promise<LightweightAgentChat> {
  const store = runtime.requireStore()
  if (
    !store.getFolderWorkspaces ||
    !store.createFolderWorkspace ||
    !store.getProjectGroups ||
    !store.createProjectGroup ||
    !store.flushPendingOrThrowAsync
  ) {
    throw new Error('当前运行环境无法创建轻量会话。')
  }
  const directory = await resolveLightweightAgentDirectory(
    store.getSettings().lightweightAgentDirectories?.[agent]
  )
  const workspace =
    store
      .getFolderWorkspaces()
      .find(
        (folder) =>
          lightweightAgentOfWorkspace(folder.id) === agent &&
          folder.folderPath === directory &&
          !folder.connectionId
      ) ??
    store.createFolderWorkspace({
      lightweightAgent: agent,
      projectGroupId: botsGroupId(
        {
          getProjectGroups: store.getProjectGroups.bind(store),
          createProjectGroup: store.createProjectGroup.bind(store)
        },
        botsRootFolder()
      ),
      folderPath: directory,
      name: LIGHTWEIGHT_AGENT_NAMES[agent]
    })
  await store.flushPendingOrThrowAsync()
  const sessionId = randomUUID()
  const created = await createStructuredAgentSessionForWorktree({
    runtime,
    ensureHost: () => requireStructuredHost(runtime),
    caller: { callerKey: 'lightweight-agent' },
    envelope: {
      sessionId,
      clientOperationId: mintAgentSessionOperationId(Date.now()),
      expectedRuntimeFence: null,
      payloadFingerprint: ''
    },
    worktree: `id:${folderWorkspaceKey(workspace.id)}`,
    agent,
    atRest: true,
    activate: false
  })
  if (!created.ok) {
    throw new Error(`无法新建 ${LIGHTWEIGHT_AGENT_NAMES[agent]} 会话：${created.refusal.message}`)
  }
  return {
    sessionId,
    workspaceId: folderWorkspaceKey(workspace.id),
    agent,
    title: LIGHTWEIGHT_AGENT_NAMES[agent],
    lastActiveAt: Date.now()
  }
}

export async function setLightweightAgentDirectory(
  runtime: OrcaRuntimeService,
  agent: LightweightAgent,
  directory: string | null
): Promise<void> {
  if (directory !== null) {
    await resolveLightweightAgentDirectory(directory)
  }
  const store = runtime.requireStore()
  if (!store.updateSettingsAndFlush) {
    throw new Error('当前运行环境无法保存默认工作目录。')
  }
  const directories = { ...store.getSettings().lightweightAgentDirectories }
  if (directory === null) {
    delete directories[agent]
  } else {
    directories[agent] = directory
  }
  await store.updateSettingsAndFlush({ lightweightAgentDirectories: directories })
}
