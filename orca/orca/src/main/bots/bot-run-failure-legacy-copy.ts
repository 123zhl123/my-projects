import type { BotFailureCode } from '../../shared/bots/bot-failure-copy'

export const LEGACY_RUN_FAILURE_COPY: Partial<Record<BotFailureCode, string>> = {
  lookUnfinished: "The last look didn't finish.",
  lookTimedOut: 'The last look was stopped after {{minutes}} min.',
  lookInterrupted: 'Orca stopped during the last look.',
  lookCouldNotStart: "The last look couldn't start.",
  lookAsleep: 'The last look was missed because this computer was asleep.',
  tidyUpUnfinished: "The last tidy-up didn't finish.",
  tidyUpTimedOut: 'The last tidy-up was stopped after {{minutes}} min.',
  tidyUpCouldNotStart: "The last tidy-up couldn't start.",
  tidyUpAsleep: 'The last tidy-up was missed because this computer was asleep.',
  tidyUpUnreadChats: "The last tidy-up couldn't read its chats, so it didn't run.",
  tidyUpNoDraft: "The last tidy-up didn't reply with a new MEMORY.md.",
  tidyUpNoOps: "The last tidy-up's reply wasn't a list of changes Orca could read.",
  tidyUpAllSkipped:
    'Orca skipped every change the last tidy-up asked for, so nothing changed. ({{detail}})',
  tidyUpNotListLines:
    "The last tidy-up didn't run: MEMORY.md has more than a few lines that aren't list lines, and ops Tidy-up reads only list lines.",
  tidyUpMovedOnly:
    'The last tidy-up moved status lines to memory/journal/, but Orca could not use the rest of its reply. ({{detail}})',
  tidyUpBadTopic: "The last tidy-up named a topic file Orca can't write, so nothing changed.",
  tidyUpTooLong:
    "The last tidy-up's MEMORY.md was over {{max}} lines and no shorter, so nothing changed.",
  tidyUpTooManyRemoved: 'The last tidy-up took out too many lines at once, so nothing changed.',
  tidyUpTooManyAdded: 'The last tidy-up added too many new lines at once, so nothing changed.',
  tidyUpNotCopied:
    "The last tidy-up filed a line MEMORY.md doesn't have; new facts go in MEMORY.md, so nothing changed.",
  tidyUpTooManyFiled: 'The last tidy-up filed more than {{max}} lines at once, so nothing changed.',
  tidyUpChanged: 'MEMORY.md changed during the last tidy-up, so nothing changed.',
  tidyUpNotApplied: "The last tidy-up's changes couldn't be saved, so nothing changed."
}
