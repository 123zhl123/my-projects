import { expect, it } from 'vitest'
import { agentSessionFailureWords } from '../failures/agent-session-failure-words'
import type {
  AgentJournalPlainStatusItem,
  AgentJournalRenderItem
} from '../journal/agent-session-journal-types'
import { createStructuredAgentSessionMessageProjection } from './structured-agent-session-message-stream'
import { projectStructuredAgentSessionMessages } from './structured-agent-session-message-projection'

const hook = 'clamping SessionEnd hook timeout to 3s in /plugins/aflow/hooks/hooks.json'
const experimental = 'Under-development features enabled: chronicle.'
const warning = (
  id: number,
  text: string
): AgentJournalRenderItem & { body: AgentJournalPlainStatusItem } => ({
  itemId: String(id),
  revision: 1,
  sequence: id,
  observedAt: id,
  body: {
    kind: 'status',
    text,
    tone: 'warning',
    providerFrame: {
      provider: 'codex',
      kind: 'notification:warning',
      payload: { head: '{}', byteLength: 2, digest: 'fixture', truncated: false }
    }
  }
})
const noOptimistic: [] = []
const noSubmissions: [] = []

it('collapses repeated config warnings across live commits and saved history while preserving errors and runtime warnings', () => {
  const project = createStructuredAgentSessionMessageProjection()
  const config = [warning(1, hook), warning(2, hook), warning(3, experimental)]
  expect(project(config, noOptimistic, noSubmissions).map((row) => row.id)).toEqual(['1', '3'])
  const failure: AgentJournalRenderItem = {
    ...warning(8, hook),
    body: {
      ...warning(8, hook).body,
      ...agentSessionFailureWords(
        { kind: 'providerResponseFailed', detail: { text: hook, audience: 'person' } },
        { surface: 'row' }
      )
    }
  }
  const error: AgentJournalRenderItem = {
    ...warning(9, hook),
    body: { ...warning(9, hook).body, tone: 'error' }
  }
  const items = [
    ...config,
    warning(4, experimental),
    warning(5, hook),
    warning(6, 'Model rerouted; check your output.'),
    warning(7, 'Model rerouted; check your output.'),
    failure,
    error
  ]
  const expected = ['1', '3', '6', '7', '8', '9']
  expect(project(items, noOptimistic, noSubmissions).map((row) => row.id)).toEqual(expected)
  expect(projectStructuredAgentSessionMessages(items, [], []).map((row) => row.id)).toEqual(
    expected
  )
  expect(items).toHaveLength(9)
})

it('keeps changed config, other producers and incomplete warnings, and reselects the first occurrence after paging', () => {
  const other = warning(3, hook.replace('/aflow/', '/monitor/'))
  const child = { ...warning(4, hook), agentId: 'child' }
  const shortened = { ...warning(5, hook), shortened: true as const }
  const head = warning(1, hook)
  const tail = [warning(2, hook), other, child, shortened]
  const project = createStructuredAgentSessionMessageProjection()
  expect(project(tail, noOptimistic, noSubmissions).map((row) => row.id)).toEqual([
    '2',
    '3',
    '4',
    '5'
  ])
  expect(project([head, ...tail], noOptimistic, noSubmissions).map((row) => row.id)).toEqual([
    '1',
    '3',
    '4',
    '5'
  ])
  expect(
    project(
      [warning(2, 'A different warning.'), other, child, shortened],
      noOptimistic,
      noSubmissions
    ).map((row) => row.id)
  ).toEqual(['2', '3', '4', '5'])
})
