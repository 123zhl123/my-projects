import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { callBotRpc } from '@/lib/bot-hosts'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { BotGroup, BotGroupRemoteAsk } from '../../../../shared/bots/bot-group'
import type { BotGroupRemoteTurnDetails } from '../../../../shared/bots/bot-group-remote-session'
import { NativeChatAgentControls } from '../native-chat/messages/actions/NativeChatAgentControls'
import { useNativeChatFileLinkClick } from '../native-chat/links/actions/use-native-chat-file-link-click'
import { activateAiVaultStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import { captureRuntimeEnvironmentRequestRevision } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'

type Details = BotGroupRemoteTurnDetails & { environmentId: string; pairingRevision: number }

export function BotGroupRemoteReplyActions({
  group,
  ask,
  text,
  tabId
}: {
  group: BotGroup
  ask: BotGroupRemoteAsk
  text: string
  tabId?: string
}): React.JSX.Element {
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [opening, setOpening] = useState(false)
  const current = useRef(0)
  const read = useCallback(async () => {
    const ticket = ++current.current
    if (!ask.remoteSession) {
      return
    }
    setLoading(true)
    setError(null)
    try {
      const result = await callBotRpc<Details>(group, 'bots.groups.remoteTurnDetails', {
        groupId: group.id,
        requestId: ask.requestId
      })
      if (current.current === ticket) {
        setDetails(result)
      }
    } catch (error) {
      if (current.current === ticket) {
        setDetails(null)
        setError(String(error))
      }
    } finally {
      if (current.current === ticket) {
        setLoading(false)
      }
    }
  }, [group, ask.requestId, ask.remoteSession])
  useEffect(() => {
    void read()
    return () => {
      current.current += 1
    }
  }, [read])
  const context = useMemo(
    () =>
      details
        ? {
            worktreeId: folderWorkspaceKey(details.folderWorkspaceId),
            worktreePath: details.folderPath,
            runtimeEnvironmentId: details.environmentId,
            sourceTabId: tabId
          }
        : null,
    [details, tabId]
  )
  const openFile = useNativeChatFileLinkClick(context)
  const openSession = async (): Promise<void> => {
    if (!details || opening) {
      return
    }
    const ticket = ++current.current
    const target = { hostId: `runtime:${details.environmentId}` as const }
    const workspaceId = folderWorkspaceKey(details.folderWorkspaceId)
    const stillCurrent = (): boolean => {
      if (current.current !== ticket) {
        return false
      }
      try {
        captureRuntimeEnvironmentRequestRevision(details.environmentId, details.pairingRevision)
        return true
      } catch {
        return false
      }
    }
    setOpening(true)
    try {
      captureRuntimeEnvironmentRequestRevision(details.environmentId, details.pairingRevision)
      await callBotRpc(
        target,
        'agentSession.reveal',
        { sessionId: details.sessionId },
        { expectedEnvironmentPairingRevision: details.pairingRevision }
      )
      const { readPairedChatTab } =
        await import('@/runtime/web-session-tabs-sync/inventory/paired-chat-tab-reply')
      await readPairedChatTab({
        environmentId: details.environmentId,
        worktreeId: workspaceId,
        sessionId: details.sessionId,
        timeoutMs: 15_000,
        signal: new AbortController().signal,
        current: stillCurrent
      })
      if (stillCurrent()) {
        await activateAiVaultStructuredSession(
          { structuredSession: { sessionId: details.sessionId, workspaceId } },
          undefined,
          { kind: 'environment', environmentId: details.environmentId }
        )
      }
    } catch (error) {
      toast.error(String(error))
    } finally {
      setOpening(false)
    }
  }
  const unavailable = !ask.remoteSession
  return (
    <>
      {details?.documents.length ? (
        <p data-group-related-files className="text-xs text-chat-foreground-faint">
          相关文件：
          {details.documents.map((file, index) => (
            <span key={file.path}>
              {index ? '、' : ''}「
              <a
                data-file-host={details.environmentId}
                href={file.path}
                className="underline underline-offset-2"
                onClick={(event) => {
                  event.preventDefault()
                  try {
                    captureRuntimeEnvironmentRequestRevision(
                      details.environmentId,
                      details.pairingRevision
                    )
                    openFile?.(event, file.path)
                  } catch (error) {
                    toast.error(String(error))
                  }
                }}
              >
                {file.name}
              </a>
              」
            </span>
          ))}
          <span className="ml-2">来自 {ask.computer}</span>
        </p>
      ) : null}
      {unavailable ? (
        <p role="status" className="text-xs text-chat-warning">
          此远端请求未建立独立群内会话。升级远端后发起新一轮消息，方可查看相关文件和群内会话。
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-chat-warning">
          {error}
        </p>
      ) : null}
      {details?.documentsState === 'running' ? (
        <p className="text-xs text-chat-foreground-faint">
          远端本轮仍在运行，相关文件尚未全部就绪。
        </p>
      ) : null}
      <NativeChatAgentControls
        markdown={text}
        timestamp={null}
        onScrollToTop={() => {}}
        action={
          <>
            <Button
              variant="ghost"
              size="xs"
              disabled={!details || loading || opening || unavailable}
              onClick={() => void openSession()}
            >
              群内会话
            </Button>
            {!unavailable ? (
              <Button variant="ghost" size="xs" disabled={loading} onClick={() => void read()}>
                {loading ? '读取中…' : '刷新相关文件'}
              </Button>
            ) : null}
          </>
        }
      />
    </>
  )
}
