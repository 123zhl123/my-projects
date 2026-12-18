import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { MatterCollectionStore } from './matter-collection-store'
import { collectMatterTodos } from './matter-todo-acquisition'
import { collectMatterHistory } from './matter-collection-acquisition'

it.skipIf(process.platform === 'win32')(
  'reads pending pages and refreshes imported completed tasks using only list/get',
  async () => {
    const directory = mkdtempSync(join(tmpdir(), 'matter-todo-cli-'))
    const file = join(directory, 'responses.json')
    const program = join(directory, 'dws')
    const store = new MatterCollectionStore(join(directory, 'mail.sqlite'))
    const a = { taskId: 'a', subject: '第一条', isDone: false, modifiedTime: 1796300000000 }
    const b = { taskId: 'b', subject: '第二条', isDone: false, modifiedTime: 1796300000000 }
    const payload = {
      pages: {
        '1': { todoCards: [{ taskId: 'a' }], hasMore: true },
        '2': { todoCards: [{ taskId: 'b' }], hasMore: false }
      },
      details: { a, b }
    }
    writeFileSync(
      program,
      `#!${process.execPath}\nconst fs = require('node:fs');\nconst args = process.argv.slice(2);\nif (args[0] !== '--profile' || args[1] !== 'corp:000123') process.exit(3);\nconst value = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));\nif (args.includes('auth') && args.includes('status')) console.log(JSON.stringify({authenticated:true,corp_id:'corp',user_id:'000123'}));\nelse if (args.includes('list')) console.log(JSON.stringify({success:true,result:value.pages[args[args.indexOf('--page')+1]]}));\nelse if (args.includes('get')) console.log(JSON.stringify({success:true,result:{todoDetailModel:value.details[args[args.indexOf('--task-id')+1]]}}));\nelse process.exit(4);\n`
    )
    chmodSync(program, 0o755)
    vi.stubEnv('PATH', directory)
    try {
      writeFileSync(file, JSON.stringify(payload))
      const config = { ...store.config(), profile: 'corp:000123', enabled: true }
      await collectMatterHistory(config, store, new AbortController().signal, () => {})
      expect(config.sources[0].lastSuccessAt).toBeTruthy()
      expect(
        store
          .items('corp:000123')
          .map((item) => item.todo?.taskId)
          .sort()
      ).toEqual(['a', 'b'])
      payload.pages = {
        '1': { todoCards: [], hasMore: false },
        '2': { todoCards: [], hasMore: false }
      }
      payload.details.a = { ...a, isDone: true }
      writeFileSync(file, JSON.stringify(payload))
      await collectMatterTodos('corp:000123', store, new AbortController().signal)
      expect(
        store.items('corp:000123').find((item) => item.todo?.taskId === 'a')?.todo?.isDone
      ).toBe(true)
      expect(store.items('corp:000123')).toHaveLength(2)
      payload.pages = {
        '1': { todoCards: [{ taskId: 'a' }], hasMore: true },
        '2': { todoCards: [{ taskId: 'a' }], hasMore: true }
      }
      writeFileSync(file, JSON.stringify(payload))
      const successfulAt = config.sources[0].lastSuccessAt
      await collectMatterHistory(config, store, new AbortController().signal, () => {})
      expect(config.sources[0].error).toContain('翻页没有推进')
      expect(config.sources[0].lastSuccessAt).toBe(successfulAt)
      expect(store.items('corp:000123')).toHaveLength(2)
    } finally {
      vi.unstubAllEnvs()
      store.close()
      rmSync(directory, { recursive: true, force: true })
    }
  }
)
