import { expect, it } from 'vitest'
import { AgentModelCatalogStore } from './agent-model-catalog-store'
import {
  applyStructuredAgentSessionModelCatalog,
  applyStructuredAgentSessionOptions,
  commitStructuredAgentSessionOptionValues,
  createStructuredAgentSessionOptionState
} from '../../../shared/agent-session/options/structured-agent-session-options'
import { structuredAgentSessionShownSnapshot } from '../../../shared/agent-session/options/view/structured-agent-session-option-view'
import { structuredAgentSessionSeedCatalog } from '../../../shared/agent-session/options/model-catalog/structured-agent-session-seed-catalog'

it('keeps the CodeFuse catalog selectable across current-model reports and repeated picks', () => {
  const models = ['antchat/DeepSeek-V4.1-Flash-1017[1m]', 'antchat/GLM-5.3'].map((id) => ({
    id,
    label: id,
    isDefault: false,
    efforts: []
  }))
  const store = new AgentModelCatalogStore()
  store.recordSuccess(
    'cfuse-account',
    'cfuse',
    {
      origin: 'probe',
      complete: true,
      configured: {},
      models
    },
    'discovery'
  )
  store.recordSuccess(
    'cfuse-account',
    'cfuse',
    {
      origin: 'live-session',
      models: [models[0]]
    },
    'live'
  )
  expect(store.observation('cfuse-account')?.models.map(({ id }) => id)).toEqual(
    models.map(({ id }) => id)
  )

  const seed = structuredAgentSessionSeedCatalog('cfuse')
  let state = applyStructuredAgentSessionModelCatalog(
    createStructuredAgentSessionOptionState('cfuse', seed),
    seed,
    { origin: 'probe', models, fetchedAt: 1 },
    { newLaunch: false, coherentCatalog: true }
  )
  for (const model of [models[0], models[1], models[0]]) {
    state = applyStructuredAgentSessionOptions(
      state,
      seed,
      {
        models: [model],
        listedModelIds: [model.id],
        current: { model: model.id, defaulted: [] }
      },
      { newLaunch: false, coherentCatalog: true }
    )
    state = commitStructuredAgentSessionOptionValues(state, { model: model.id })
    const menu = structuredAgentSessionShownSnapshot(state).find(({ id }) => id === 'model')!
    expect(menu.kind.type).toBe('select')
    if (menu.kind.type === 'select') {
      expect(menu.kind.choices.map(({ value }) => value)).toEqual(models.map(({ id }) => id))
      expect(menu.kind.currentValue).toBe(model.id)
    }
    expect(state.record.agent).toBe('cfuse')
  }
})
