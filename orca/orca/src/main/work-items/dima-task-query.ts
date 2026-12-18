import type { InternalTaskRole } from '../../shared/work-items/internal-task-types'

export function dimaTaskFilters(staffId: unknown, role: InternalTaskRole): string[][] {
  if (typeof staffId !== 'string' || !/^(?:WB)?\d+$/.test(staffId)) {
    throw new Error('Dima 未返回有效工号，请检查登录状态')
  }
  const assigned = ['--processor', staffId, '--processor-mode', 'assigned']
  const created = ['--filter', `creator=${staffId}`]
  return role === 'assigned' ? [assigned] : role === 'created' ? [created] : [assigned, created]
}
