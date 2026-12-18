import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { planCommitMessageGeneration } from '../../shared/source-control/ai/generation/commit-message-plan'
import {
  CURRENT_MATTER_MODEL_DEFAULTS_VERSION,
  DEFAULT_MATTER_COLLECTION_AGENT_ID,
  DEFAULT_MATTER_COLLECTION_MODEL,
  formatMatterCollectionModelLabel,
  type MatterCollectionConfig
} from '../../shared/work-items/matter-collection-types'
import { resolveMatterGenerationTarget } from './matter-collection-agent'
import { MatterCollectionStore } from './matter-collection-store'
import {
  loadInitialMatterConfig,
  matterConfigSchema,
  migrateLegacyMatterConfigModelDefaults
} from './matter-collection-validation'

describe('matter collection model defaults, migration, and Gemini 4 Hydrogen High invocation', () => {
  it('defaults fresh configs to Antigravity Gemini 4 Hydrogen (High)', () => {
    const store = new MatterCollectionStore(':memory:')
    const dir = mkdtempSync(join(tmpdir(), 'matter-default-'))
    try {
      expect(store.hasConfig()).toBe(false)
      const config = loadInitialMatterConfig(store, dir)
      expect(config.agentId).toBe(DEFAULT_MATTER_COLLECTION_AGENT_ID)
      expect(config.agentId).toBe('antigravity')
      expect(config.model).toBe(DEFAULT_MATTER_COLLECTION_MODEL)
      expect(config.model).toBe('gemini-4-hydrogen-high')
      expect(config.modelDefaultsVersion).toBe(CURRENT_MATTER_MODEL_DEFAULTS_VERSION)
      // Empty fresh database should not be written until the user configures or bootstraps it.
      expect(store.hasConfig()).toBe(false)
      expect(formatMatterCollectionModelLabel(config)).toBe('Gemini 4 Hydrogen (High)')
    } finally {
      store.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('migrates legacy DeepSeek defaults to Gemini 4 Hydrogen (High) while preserving explicit choices', () => {
    const base: Omit<MatterCollectionConfig, 'agentId' | 'model' | 'modelDefaultsVersion'> = {
      profile: 'ding123:446055',
      identity: '周洪立，花名初离',
      enabled: true,
      intervalMinutes: 30,
      startAt: 1796000000000,
      sources: [{ id: 'grp-1', name: 'Evobase 建设开发群', kind: 'group', scheduled: true, realtime: true }]
    }

    // Legacy cfuse + deepseek-flash-1017 -> migrated
    const fromDeepSeek = migrateLegacyMatterConfigModelDefaults({
      ...base,
      agentId: 'cfuse',
      model: 'deepseek-flash-1017'
    })
    expect(fromDeepSeek.migrated).toBe(true)
    expect(fromDeepSeek.config.agentId).toBe('antigravity')
    expect(fromDeepSeek.config.model).toBe('gemini-4-hydrogen-high')
    expect(fromDeepSeek.config.modelDefaultsVersion).toBe(CURRENT_MATTER_MODEL_DEFAULTS_VERSION)

    // Legacy cfuse + empty model -> migrated
    const fromEmptyCfuse = migrateLegacyMatterConfigModelDefaults({
      ...base,
      agentId: 'cfuse',
      model: ''
    })
    expect(fromEmptyCfuse.migrated).toBe(true)
    expect(fromEmptyCfuse.config.agentId).toBe('antigravity')
    expect(fromEmptyCfuse.config.model).toBe('gemini-4-hydrogen-high')

    // Legacy explicit Codex choice -> preserved
    const fromCodex = migrateLegacyMatterConfigModelDefaults({
      ...base,
      agentId: 'codex',
      model: 'gpt-5.4'
    })
    expect(fromCodex.config.agentId).toBe('codex')
    expect(fromCodex.config.model).toBe('gpt-5.4')
    expect(fromCodex.config.modelDefaultsVersion).toBe(CURRENT_MATTER_MODEL_DEFAULTS_VERSION)

    // Explicit post-migration choice back to cfuse/deepseek -> NOT overridden
    const explicitPostMigration = migrateLegacyMatterConfigModelDefaults({
      ...base,
      agentId: 'cfuse',
      model: 'deepseek-flash-1017',
      modelDefaultsVersion: CURRENT_MATTER_MODEL_DEFAULTS_VERSION
    })
    expect(explicitPostMigration.migrated).toBe(false)
    expect(explicitPostMigration.config.agentId).toBe('cfuse')
    expect(explicitPostMigration.config.model).toBe('deepseek-flash-1017')
  })

  it('persists migrated config when loading an existing legacy database row', () => {
    const store = new MatterCollectionStore(':memory:')
    const dir = mkdtempSync(join(tmpdir(), 'matter-migrate-'))
    try {
      store.configure({
        profile: 'ding123:446055',
        identity: '初离',
        agentId: 'cfuse',
        model: 'deepseek-flash-1017',
        enabled: true,
        intervalMinutes: 30,
        startAt: 1796000000000,
        sources: [{ id: 'grp-1', name: '开发群', kind: 'group', scheduled: true, realtime: false }]
      })
      const loaded = loadInitialMatterConfig(store, dir)
      expect(loaded.agentId).toBe('antigravity')
      expect(loaded.model).toBe('gemini-4-hydrogen-high')
      expect(store.config().agentId).toBe('antigravity')
      expect(store.config().model).toBe('gemini-4-hydrogen-high')
      expect(store.config().modelDefaultsVersion).toBe(CURRENT_MATTER_MODEL_DEFAULTS_VERSION)
    } finally {
      store.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves Antigravity model aliases and effort suffixes accurately', () => {
    expect(resolveMatterGenerationTarget({})).toEqual({
      agentId: 'antigravity',
      model: 'gemini-4-hydrogen-high',
      thinkingLevel: 'high'
    })
    expect(
      resolveMatterGenerationTarget({ agentId: 'antigravity', model: 'Gemini 4 Hydrogen (High)' })
    ).toEqual({
      agentId: 'antigravity',
      model: 'gemini-4-hydrogen-high',
      thinkingLevel: 'high'
    })
    expect(
      resolveMatterGenerationTarget({ agentId: 'antigravity', model: 'gemini-4-hydrogen-xhigh' })
    ).toEqual({
      agentId: 'antigravity',
      model: 'gemini-4-hydrogen-xhigh',
      thinkingLevel: 'xhigh'
    })
    expect(
      resolveMatterGenerationTarget({ agentId: 'antigravity', model: 'gemini-4-hydrogen-medium' })
    ).toEqual({
      agentId: 'antigravity',
      model: 'gemini-4-hydrogen-medium',
      thinkingLevel: 'medium'
    })
    expect(
      resolveMatterGenerationTarget({ agentId: 'codex', model: 'gpt-5.4' })
    ).toEqual({
      agentId: 'codex',
      model: 'gpt-5.4',
      thinkingLevel: 'high'
    })
  })

  it('plans an Antigravity stream-json CLI command for Gemini 4 Hydrogen High', () => {
    const target = resolveMatterGenerationTarget({
      agentId: 'antigravity',
      model: 'gemini-4-hydrogen-high'
    })
    const planned = planCommitMessageGeneration(
      {
        agentId: target.agentId,
        model: target.model!,
        thinkingLevel: target.thinkingLevel,
        toolFree: true
      },
      '{"test":true}'
    )
    expect(planned.ok).toBe(true)
    if (!planned.ok) {
      return
    }
    expect(planned.plan.binary).toBe('agy')
    expect(planned.plan.outputFormat).toBe('antigravity-stream-json')
    expect(planned.plan.args).toContain('--sandbox')
    expect(planned.plan.args).toContain('--model')
    expect(planned.plan.args[planned.plan.args.indexOf('--model') + 1]).toBe(
      'gemini-4-hydrogen-high'
    )
    expect(planned.plan.args).toContain('--effort')
    expect(planned.plan.args[planned.plan.args.indexOf('--effort') + 1]).toBe('high')
    expect(planned.plan.stdinPayload).toContain('"event":"user"')
    expect(planned.plan.stdinPayload).toContain('{\\"test\\":true}')

    const parsedSchema = matterConfigSchema.parse({
      profile: 'ding123:446055',
      identity: '初离',
      enabled: false,
      intervalMinutes: 30,
      startAt: 1796000000000,
      sources: []
    })
    expect(parsedSchema.agentId).toBe('antigravity')
    expect(parsedSchema.model).toBe('gemini-4-hydrogen-high')
  })
})
