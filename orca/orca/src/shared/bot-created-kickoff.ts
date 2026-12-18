/** Orca's turn to a bot it just created; the chat shows a notice row in its place. */
export const BOT_CREATED_KICKOFF = 'Orca：你已创建完成，请开始首次运行配置。'

/** What status shows as the kickoff turn's prompt, since the owner never typed it. */
export const BOT_CREATED_STATUS_LABEL = '正在初始化'

/** A hook reports the kickoff as the agent's prompt, so status producers relabel it. An import's
 *  kickoff starts with it too. */
export function isBotCreatedKickoff(prompt: string): boolean {
  return [
    BOT_CREATED_KICKOFF,
    'Orca: you were just created. Start your first-run setup.',
    'Orca: you were just created. Start your first-run setup.'
  ].some((opening) => prompt.trim().startsWith(opening))
}
