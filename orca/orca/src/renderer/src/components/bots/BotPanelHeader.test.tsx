// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Bot } from '../../../../shared/bot-types'
import type { FolderWorkspace } from '../../../../shared/folder-workspaces/folder-workspace-types'

const mockState = vi.hoisted(() => ({
  hostLabel: null as string | null
}))

const HOME = {
  id: 'fw-1',
  name: '交付流程 Bot',
  folderPath: '/tmp/delivery-bot',
  createdAt: 1,
  updatedAt: 1
} as FolderWorkspace

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: unknown) => unknown) =>
    selector({
      folderWorkspaces: [HOME],
      setRightSidebarTab: vi.fn()
    })
}))

vi.mock('@/store/folder-workspaces/folder-workspace-record-index', () => ({
  selectFolderWorkspaceOnHost: () => HOME
}))

vi.mock('./use-bot-host-label', () => ({
  useBotHostLabel: () => mockState.hostLabel
}))

vi.mock('./use-bot-worker-statuses', () => ({
  useBotWorkerWorkspaces: () => ({ childWorktrees: [] })
}))

vi.mock('./use-bot-usage-limit-stops', () => ({
  useBotUsageLimitStops: () => []
}))

vi.mock('./BotPictureButton', () => ({
  BotPictureButton: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
}))

import { BotPanelHeader } from './BotPanelHeader'

const BOT: Bot = {
  id: 'bot-delivery',
  name: '交付流程 Bot',
  hostId: 'local',
  folder: 'delivery',
  folderWorkspaceId: 'fw-1',
  agent: 'codex',
  avatar: null,
  paused: false,
  permissionMode: 'ask',
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  chatSessionId: 'chat-home',
  linear: null,
  github: null,
  createdAt: 1,
  updatedAt: 1
}

const NO_PICTURE = {
  src: null,
  picking: false,
  pick: vi.fn(),
  clear: vi.fn(),
  error: null
} as unknown as Parameters<typeof BotPanelHeader>[0]['picture']

afterEach(() => {
  cleanup()
  mockState.hostLabel = null
})

describe('BotPanelHeader', () => {
  it('renders only the bot name without any reply/activity/idle subtitle on local active bots', () => {
    const { container } = render(
      <BotPanelHeader
        bot={BOT}
        now={{ needsYou: 1, working: 2 }}
        quiet={{ running: 'Mentions triage', next: null }}
        picture={NO_PICTURE}
      />,
      { wrapper: TooltipProvider }
    )
    const header = container.querySelector('[data-bot-panel-header]')!
    expect(screen.getByText('交付流程 Bot')).toBeTruthy()
    expect(header.textContent?.trim()).toBe('交付流程 Bot')
    expect(screen.queryByText(/Idle|空闲|Replying|正在|working|进行中|need you|需要你/i)).toBeNull()
  })

  it('shows paused status when the bot is paused', () => {
    render(
      <BotPanelHeader
        bot={{ ...BOT, paused: true }}
        now={{ needsYou: 0, working: 0 }}
        picture={NO_PICTURE}
      />,
      { wrapper: TooltipProvider }
    )
    expect(screen.getByText('交付流程 Bot')).toBeTruthy()
    expect(screen.getByText(/Paused|已暂停/)).toBeTruthy()
  })

  it('keeps remote host label for paired-server bots', () => {
    mockState.hostLabel = 'm4 air'
    render(
      <BotPanelHeader
        bot={BOT}
        now={{ needsYou: 0, working: 0 }}
        picture={NO_PICTURE}
      />,
      { wrapper: TooltipProvider }
    )
    expect(screen.getByText('交付流程 Bot')).toBeTruthy()
    expect(screen.getByText('m4 air')).toBeTruthy()
  })
})
