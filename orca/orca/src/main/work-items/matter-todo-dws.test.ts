import { expect, it } from 'vitest'
import { parseMatterTodo, parseMatterTodoPage } from './matter-todo-dws'

it('decodes the observed todoCards page and todoDetailModel without losing identity or completion', () => {
  expect(
    parseMatterTodoPage({
      page: 1,
      size: 20,
      hasMore: true,
      todoCards: [{ taskId: '000123', finalStatusStage: 0 }]
    })
  ).toEqual({ taskIds: ['000123'], hasMore: true })
  const raw = {
    taskId: '000123',
    subject: '发布前检查\n保留完整说明',
    description: '先核对结果',
    isDone: false,
    dueTime: 1796400000000,
    createdTime: 1796300000000,
    modifiedTime: 1796310000000,
    creatorInfo: { userId: 42, name: '创建者', nick: '初离' },
    executorInfos: [{ userId: '000421', name: '执行人' }],
    priority: 30,
    detailUrl: { pcUrl: 'https://n.dingtalk.com/detail?taskId=000123' }
  }
  const todo = parseMatterTodo({ todoDetailModel: raw })
  expect(todo).toEqual({
    taskId: '000123',
    subject: '发布前检查\n保留完整说明',
    description: '先核对结果',
    isDone: false,
    dueAt: 1796400000000,
    createdAt: 1796300000000,
    modifiedAt: 1796310000000,
    finishedAt: undefined,
    creator: '初离',
    executors: ['执行人'],
    priority: 30,
    url: 'https://n.dingtalk.com/detail?taskId=000123',
    original: raw
  })
  expect(
    parseMatterTodo({ ...raw, isDone: true, finishTime: 1796410000000, dueTime: 0 }).finishedAt
  ).toBe(1796410000000)
  expect(
    parseMatterTodo({ ...raw, dueTime: 0, detailUrl: { pcUrl: 'javascript:alert(1)' } }).url
  ).toBeUndefined()
  expect(parseMatterTodo({ ...raw, dueTime: 0 }).dueAt).toBeUndefined()
  expect(
    parseMatterTodo({
      ...raw,
      detailUrl: {
        pcUrl:
          'dingtalk://dingtalkclient/page/link?url=https%3A%2F%2Fn.dingtalk.com%2Fdetail%3FtaskId%3D000123'
      }
    }).url
  ).toBe('https://n.dingtalk.com/detail?taskId=000123')
  expect(() => parseMatterTodo({ ...raw, isDone: 'false' })).toThrow('完成状态')
  expect(() => parseMatterTodo({ ...raw, taskId: '' })).toThrow('taskId')
  expect(() => parseMatterTodoPage({ todos: [] })).toThrow('分页标记')
})
