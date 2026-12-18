import { createContext, type ReactNode } from 'react'

export const BotGroupReplyContext = createContext<{
  documents?: ReactNode
  actions?: ReactNode
} | null>(null)
