// The open item in the list's place: the back row over the item, and its place in the list with ↑ ↓ to the
// previous and next item in the comment box's tool row. Esc, and Back's chord (Cmd+[ / Alt+Left), go back
// from anywhere in it; ⌥⌘↑ / ⌥⌘↓ step, even while typing. Typing or dictating anywhere in it goes to the
// comment box. A step keeps focus on the arrow or the comment box it came from; offline only the item is off.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ExternalLink, House, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { openBotHomeTab } from '@/lib/bot-catalog'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { openBotSession } from '../bot-session-open'
import { BotItemView } from './BotItemView'
import type { BotItemCommentBoxHandle } from './use-bot-item-comment-box-handle'
import { typeIntoBotItemComment } from './bot-item-comment-typing'
import { registerDictationInputOwner } from '../../dictation/dictation-insertion-target'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { BotItemsReadFailed } from './BotItemsReadFailed'
import { BotAvatar } from '../BotAvatar'
import type { BotItemWalkState } from './use-bot-item-walk'
import { BotItemStepper, botItemStepArrow } from './BotItemStepper'
import { useBotItemChords, type BotItemStepOrigin } from './use-bot-item-chords'

const PENDING_NOTICE_DELAY_MS = 400

/** What the pane hands the item: the ref its comment box fills, the arrows for its tool row, and the
 *  call it makes once per mount when the item first shows. */
export type BotItemPaneSlots = {
  comment: React.RefObject<BotItemCommentBoxHandle | null>
  nav: React.ReactNode
  onShown: (item: BotItem) => void
  onLoading: () => (() => void) | undefined
}

export function BotItemPane({
  bot,
  uid,
  listed,
  walk,
  offline,
  onBack,
  named = false
}: {
  bot: Bot
  uid: string
  /** The item's list row: its header shows from it while the item reads. */
  listed?: BotItem
  walk: BotItemWalkState
  offline: boolean
  onBack: () => void
  /** Opened from a group's list: the back row names whose item it is. */
  named?: boolean
}): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ uid: string; item: BotItem } | null>(null)
  const shownItem = listed ?? (loaded?.uid === uid ? loaded.item : undefined)
  return (
    <BotItemPaneFrame
      walk={walk}
      offline={offline}
      onBack={onBack}
      owner={named ? bot : null}
      trailing={shownItem ? <BotItemTopChatLink bot={bot} item={shownItem} /> : null}
    >
      {(slots) => (
        <BotItemView
          key={uid}
          bot={bot}
          uid={uid}
          listed={listed}
          takeFocus={takeFocus}
          commentRef={slots.comment}
          nav={slots.nav}
          onShown={(item) => {
            setLoaded({ uid, item })
            slots.onShown(item)
          }}
          onLoading={slots.onLoading}
          onGone={walk.markGone}
        />
      )}
    </BotItemPaneFrame>
  )
}

/** Source Bot chat direct jump placed in the top-right corner of the item detail drawer. */
function BotItemTopChatLink({ bot, item }: { bot: Bot; item: BotItem }): React.JSX.Element {
  const t = useTranslate()
  const chatTitle =
    item.chat.kind === 'home'
      ? t('bots.items.homeChat', 'Home Chat')
      : (item.chat.title ?? t('bots.items.chatFallback', 'Chat'))
  const ChatIcon = item.chat.kind === 'home' ? House : MessageSquare
  const isHome = item.chat.kind === 'home'
  const disabled = item.chat.gone === true && !isHome
  const targetSessionId = isHome && item.chat.gone ? bot.chatSessionId : item.chat.id
  const openChat = (): void => {
    if (targetSessionId) {
      openBotSession(bot, targetSessionId)
    } else if (isHome) {
      void openBotHomeTab(bot)
    }
  }
  const tip = disabled
    ? t('bots.items.view.chatGone', '原会话已删除')
    : t('bots.items.view.openBotChatTip', '进入所属 Bot 会话：{{bot}} · {{chat}}', {
        bot: bot.name,
        chat: chatTitle
      })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-bot-item-top-chat-link=""
          disabled={disabled}
          onClick={openChat}
          className="inline-flex h-6 max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-background/85 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-border hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChatIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 truncate">{chatTitle}</span>
          {!disabled ? (
            <ExternalLink className="size-2.5 shrink-0 text-muted-foreground/80" aria-hidden />
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" sideOffset={4}>
        {tip}
      </TooltipContent>
    </Tooltip>
  )
}

/** The pane around an item: its keys, focus and back row. */
export function BotItemPaneFrame({
  walk,
  offline,
  onBack,
  owner = null,
  trailing = null,
  children
}: {
  walk: BotItemWalkState
  offline: boolean
  onBack: () => void
  /** Whose item it is, named after Back. */
  owner?: Bot | null
  /** Optional control anchored to the top-right corner of the detail drawer (e.g. source chat link). */
  trailing?: React.ReactNode
  children: (slots: BotItemPaneSlots) => React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const root = useRef<HTMLDivElement | null>(null)
  const comment = useRef<BotItemCommentBoxHandle | null>(null)
  const announcer = useRef<BotItemAnnouncerHandle | null>(null)
  const onLoading = useLatestHandler(() => announcer.current?.loading())
  // The committed item and place, read after a step's flush and by the item's first-show call.
  const shown = useRef({ uid: walk.uid, place: walk.place, opening: true })
  useLayoutEffect(() => {
    const now = shown.current
    // Leaving the opened item ends its (silent) opening, even if it never showed.
    shown.current = {
      uid: walk.uid,
      place: walk.place,
      opening: now.opening && now.uid === walk.uid
    }
  })
  const step = useLatestHandler((direction: 1 | -1, from: BotItemStepOrigin): void => {
    const place = shown.current.place
    if (offline || !place) {
      return
    }
    if (direction === 1 ? place.index === place.total : place.index === 1) {
      announcer.current?.say(
        direction === 1
          ? t('bots.items.view.lastItem', 'Last item')
          : t('bots.items.view.firstItem', 'First item')
      )
      return
    }
    if (walk.pending) {
      return
    }
    const before = shown.current.uid
    flushSync(() => walk.step(direction))
    if (shown.current.uid !== before) {
      focusAfterStep(root.current, comment.current, from)
    }
  })
  const onShown = useLatestHandler((item: BotItem): void => {
    const now = shown.current
    if (now.opening) {
      // The open itself, shown now or late: not announced.
      if (item.uid === now.uid) {
        shown.current = { ...now, opening: false }
      }
      return
    }
    if (item.uid === now.uid && now.place) {
      announcer.current?.say(
        t('bots.items.view.shown', 'Item {{index}} of {{total}}: {{title}}', {
          ...now.place,
          title: item.title
        })
      )
    }
  })
  const loading = useSlowPending(walk.pending)
  useBotItemChords(root, { back: onBack, step })
  // Open: focus here, so Esc works while the item reads; the item takes it once it shows.
  useEffect(() => {
    root.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const pane = root.current
    return pane
      ? registerDictationInputOwner(pane, { focusInput: () => comment.current?.focus() })
      : undefined
  }, [])
  const nav = walk.place ? (
    <BotItemStepper
      pane={root}
      place={walk.place}
      loading={loading}
      offline={offline}
      canStep={walk.canStep}
      onStep={step}
    />
  ) : null
  return (
    <div
      ref={root}
      data-bot-item-pane=""
      tabIndex={-1}
      className="@container/item-pane flex min-h-0 flex-1 flex-col pt-2 outline-none"
      onKeyDown={(event) => {
        // Menus and dialogs are portaled out of this DOM and take their own Escape first.
        if (event.key !== 'Escape') {
          typeIntoBotItemComment(event, root.current, comment.current)
          return
        }
        if (
          event.defaultPrevented ||
          isImeOwnedKeyboardEvent(event) ||
          !(event.target instanceof Node && event.currentTarget.contains(event.target))
        ) {
          return
        }
        event.preventDefault()
        onBack()
      }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-2 pb-1.5 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1">
          <Button variant="ghost" size="xs" onClick={onBack}>
            <ArrowLeft />
            {t('bots.items.tab', 'Home')}
          </Button>
          {owner ? (
            <span className="flex min-w-0 items-center gap-1.5 px-1 text-foreground">
              <BotAvatar bot={owner} className="size-4 shrink-0 rounded-full text-[9px]" />
              <span className="min-w-0 truncate">{owner.name}</span>
            </span>
          ) : null}
        </div>
        {trailing ? (
          <div className="flex max-w-[60%] min-w-0 shrink-0 items-center">{trailing}</div>
        ) : null}
      </div>
      {walk.failed ? <BotItemsReadFailed onRetry={walk.retry} closedPage /> : null}
      {/* min-w-0: a fieldset is never narrower than its content, so one long unwrapped line widened the item. */}
      <fieldset disabled={offline} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {children({ comment, nav, onShown, onLoading })}
      </fieldset>
      <BotItemAnnouncer ref={announcer} />
    </div>
  )
}

/** Nothing in the pane holds focus but the pane itself: the item takes it as it shows. */
function takeFocus(): boolean {
  const active = document.activeElement
  return active === null || active === document.body || active.hasAttribute('data-bot-item-pane')
}

/** After a step that changed the item: focus the arrow or comment box it came from, else the pane. */
function focusAfterStep(
  pane: HTMLDivElement | null,
  comment: BotItemCommentBoxHandle | null,
  from: BotItemStepOrigin
): void {
  if (from === 'editor' && comment) {
    comment.focusEnd()
    return
  }
  const arrow = from === 'editor' || from === null ? null : botItemStepArrow(pane, from)
  if (arrow && !arrow.disabled) {
    arrow.focus()
    return
  }
  const active = document.activeElement
  // Only focus the step left on nothing; a control elsewhere keeps it.
  if (from !== null || active === null || active === document.body) {
    pane?.focus({ preventScroll: true })
  }
}

/** True once `pending` has lasted a moment: shorter reads show nothing, so nothing flickers. */
function useSlowPending(pending: boolean): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!pending) {
      return
    }
    const timer = window.setTimeout(() => setSlow(true), PENDING_NOTICE_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      setSlow(false)
    }
  }, [pending])
  return pending && slow
}

type BotItemAnnouncerHandle = { say: (text: string) => void; loading: () => () => void }

/** The pane's screen-reader line. A leaf, so speaking re-renders only it. */
function BotItemAnnouncer({ ref }: { ref: React.Ref<BotItemAnnouncerHandle> }): React.JSX.Element {
  const t = useTranslate()
  const [said, setSaid] = useState('')
  const cancelLoading = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelLoading.current?.(), [])
  useImperativeHandle(ref, () => ({
    // The same words again still change the text, so they're read again.
    say: (text) => {
      cancelLoading.current?.()
      setSaid((previous) => (previous === text ? `${text} ` : text))
    },
    loading: () => {
      cancelLoading.current?.()
      setSaid('')
      let announced = false
      const stop = (): void => {
        window.clearTimeout(timer)
        if (cancelLoading.current === stop) {
          cancelLoading.current = null
          if (announced) {
            setSaid('')
          }
        }
      }
      const timer = window.setTimeout(() => {
        if (cancelLoading.current === stop) {
          announced = true
          setSaid(t('bots.items.view.loading', 'Loading item…'))
        }
      }, PENDING_NOTICE_DELAY_MS)
      cancelLoading.current = stop
      return stop
    }
  }))
  return (
    <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {said}
    </span>
  )
}
