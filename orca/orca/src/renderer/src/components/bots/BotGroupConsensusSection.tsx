import { useState } from 'react'
import { useBots } from '@/lib/bot-catalog'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import {
  BotGroupConsensusPanel,
  BotGroupConsensusEditor,
  type ConsensusDraft
} from './BotGroupConsensusPanel'

export function BotGroupConsensusSection({ group }: { group: BotGroup }): React.JSX.Element {
  const bots = useBots()
  const [draft, setDraft] = useState<ConsensusDraft | null>(null)
  return (
    <>
      <BotGroupConsensusPanel
        embedded
        group={group}
        members={bots.filter(
          (bot) =>
            bot.hostId === group.hostId && group.members.some((member) => member.botId === bot.id)
        )}
        onAdd={() => setDraft({ text: '' })}
        onEdit={(note) => setDraft({ text: note.text, note })}
      />
      {draft ? (
        <BotGroupConsensusEditor group={group} draft={draft} onClose={() => setDraft(null)} />
      ) : null}
    </>
  )
}
