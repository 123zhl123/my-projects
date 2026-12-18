import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  AGENT_SESSION_CONVERSATION_NAME_MAX_LENGTH,
  normalizeAgentSessionConversationName
} from '../../../../shared/agent-session/conversation-naming/agent-session-conversation-name'

export function SidebarChatRenameDialog({
  open,
  onOpenChange,
  initialTitle,
  dialogTitle,
  inputLabel,
  maxLength = AGENT_SESSION_CONVERSATION_NAME_MAX_LENGTH,
  onSubmit,
  failureMessage,
  formatError
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialTitle: string
  dialogTitle?: string
  inputLabel?: string
  maxLength?: number
  onSubmit: (name: string) => Promise<void>
  failureMessage?: string
  formatError?: (error: unknown) => string
}): React.JSX.Element {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState(initialTitle)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setDraft(initialTitle)
    }
  }, [open, initialTitle])

  const normalized = normalizeAgentSessionConversationName(draft)

  const handleSubmit = async (): Promise<void> => {
    if (saving || !normalized) {
      return
    }
    setSaving(true)
    try {
      await onSubmit(normalized)
      onOpenChange(false)
    } catch (error) {
      toast.error(
        formatError
          ? formatError(error)
          : (failureMessage ??
              t('bots.chats.renameFailed', "Couldn't rename this chat. Try again."))
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      {/* Stop synthetic portal events from bubbling into clickable sidebar rows. */}
      <DialogContent
        data-sidebar-chat-rename-dialog=""
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
          inputRef.current?.select()
        }}
      >
        <DialogHeader>
          <DialogTitle>{dialogTitle ?? t('bots.chats.renameTitle', 'Rename chat')}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void handleSubmit()
          }}
        >
          <Input
            ref={inputRef}
            aria-label={inputLabel ?? t('agents.chatTitle', 'Chat title')}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={maxLength}
            disabled={saving}
          />
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {t('agents.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={saving || !normalized}>
              {t('agents.save', 'Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
