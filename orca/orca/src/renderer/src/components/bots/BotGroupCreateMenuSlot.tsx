import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { openBotGroup } from '@/lib/bot-group-catalog'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { botErrorMessage } from './bot-presentation'
import {
  botGroupCreateMenuKey,
  requestBotGroupCreateMenu,
  useBotGroupCreateMenuSlot
} from './bot-group-create-menu-host'

export function BotGroupCreateMenuSlot({
  group,
  onOpen
}: {
  group: BotGroup
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const key = botGroupCreateMenuKey(group)
  const { ref, owned } = useBotGroupCreateMenuSlot(key)
  const [opening, setOpening] = useState(false)
  return (
    <span
      ref={ref}
      className="flex shrink-0 self-center"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {owned ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={opening}
          aria-label={t('auto.components.tab.bar.TabBar.b1a132357f', 'New tab')}
          data-bot-group-new-topic={group.id}
          onClick={() => {
            setOpening(true)
            void openBotGroup(group)
              .then(() => {
                requestBotGroupCreateMenu(key)
                onOpen()
              })
              .catch((error: unknown) => toast.error(botErrorMessage(error)))
              .finally(() => setOpening(false))
          }}
        >
          <Plus className="size-3.5" />
        </Button>
      )}
    </span>
  )
}
