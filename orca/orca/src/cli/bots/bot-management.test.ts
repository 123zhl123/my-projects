import { describe, expect, it } from 'vitest'
import { parseBotCreate, parseBotUpdates } from './bot-config-input'
import { botRelativePath } from './bot-files'

describe('bot management input boundaries', () => {
  it('preserves opaque member identifiers and refuses unknown configuration keys', () => {
    const members = ['123456', 'WB123456', '001234', '000012'].map((id) => ({ id, name: id }))
    expect(parseBotUpdates({ members }).members).toEqual(members)
    expect(() => parseBotUpdates({ folder: '/outside' })).toThrow()
    expect(() => parseBotCreate({ name: 'admin', agent: 'codex', folder: '/outside' })).toThrow()
    expect(parseBotCreate({ name: 'admin', agent: 'codex', startChat: false }).startChat).toBe(
      false
    )
  })

  it('rejects traversal and absolute paths on either platform', () => {
    for (const path of [
      '../SOUL.md',
      'skills/../../outside',
      '/tmp/outside',
      'C:/outside',
      'C:\\outside',
      '\\\\server\\share',
      'a\0b'
    ]) {
      expect(() => botRelativePath(path)).toThrow()
    }
    expect(botRelativePath('skills/orca-cli/SKILL.md')).toBe('skills/orca-cli/SKILL.md')
  })
})
