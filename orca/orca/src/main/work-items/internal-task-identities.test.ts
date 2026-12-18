import { describe, expect, it } from 'vitest'
import { antcodeProjectPath, antcodeTask, dimaTask } from './internal-task-parsing'
import { dimaTaskFilters } from './dima-task-query'
import { normalizeWorkspaceLinkedItem } from '../../shared/workspace-attachments/workspace-linked-item'
import { normalizeWorkspaceAttachments } from '../../shared/workspace-attachments/workspace-attachment-normalization'
import { workspaceAttachmentReferenceLabel } from '../../shared/workspace-attachments/workspace-attachments'
import {
  getWorkspaceReferenceIdentity,
  parseWorkspaceReferenceUrl
} from '../../shared/workspace-attachments/workspace-reference-identity'

describe('internal work item identity boundaries', () => {
  it.each(['446055', 'WB01395102', '001234', '0001234'])(
    'keeps employee ID %s intact in both independent query filters',
    (staffId) => {
      expect(dimaTaskFilters(staffId, 'related')).toEqual([
        ['--processor', staffId, '--processor-mode', 'assigned'],
        ['--filter', `creator=${staffId}`]
      ])
      expect(dimaTaskFilters(staffId, 'assigned')).toEqual([
        ['--processor', staffId, '--processor-mode', 'assigned']
      ])
      expect(dimaTaskFilters(staffId, 'created')).toEqual([['--filter', `creator=${staffId}`]])
    }
  )

  it('rejects numeric and option-shaped employee IDs rather than guessing a lost prefix', () => {
    for (const staffId of [1234, '--help', '', undefined]) {
      expect(() => dimaTaskFilters(staffId, 'related')).toThrow()
    }
  })

  it('preserves distinct Dima long IDs through JSON persistence and attachment deduplication', () => {
    const links = ['2026112500120966909', '2026112500120966910'].map((id) => {
      const task = dimaTask({ workItemId: id, subject: '需求', project: '知识工程 - EvoBase' })
      return normalizeWorkspaceLinkedItem(
        JSON.parse(JSON.stringify({ ...task, identifier: task.id }))
      )!
    })
    expect(links.map((link) => link.identifier)).toEqual([
      '2026112500120966909',
      '2026112500120966910'
    ])
    expect(normalizeWorkspaceAttachments(links)).toHaveLength(2)
    expect(workspaceAttachmentReferenceLabel(links[0])).toBe('2026112500120966909')
    expect(getWorkspaceReferenceIdentity(links[0])).not.toEqual(
      getWorkspaceReferenceIdentity(links[1])
    )
    expect(() => dimaTask({ workItemId: Number('2026112500120966909') })).toThrow()
    expect(
      normalizeWorkspaceLinkedItem({ ...links[0], identifier: links[1].identifier })
    ).toBeNull()
  })

  it('accepts only canonical AntCode remote hosts and preserves its global ID versus repository IID', () => {
    expect(antcodeProjectPath('git@code.alipay.com:AlgorithmTeam/PreDevAgents.git')).toBe(
      'AlgorithmTeam/PreDevAgents'
    )
    expect(antcodeProjectPath('https://code.alipay.com/re-agents/kis-console.git')).toBe(
      're-agents/kis-console'
    )
    for (const remote of [
      'https://code.alipay.com.evil/a/b.git',
      'git@code.alipay.com:a/../b.git',
      'git@code.alipay.com:a/$(id).git'
    ]) {
      expect(antcodeProjectPath(remote)).toBeNull()
    }
    const task = antcodeTask(
      { id: 437869027, iid: 2888, title: '修复' },
      'repo',
      'AlgorithmTeam/PreDevAgents',
      'pr'
    )
    expect(task.id).toBe('437869027')
    expect(task.identifier).toBe('!2888')
    expect(normalizeWorkspaceLinkedItem(task)?.provider).toBe('antcode')
    expect(() =>
      parseWorkspaceReferenceUrl('https://github.com/a/b/pull/2888', 'antcode')
    ).toThrow()
  })
})
