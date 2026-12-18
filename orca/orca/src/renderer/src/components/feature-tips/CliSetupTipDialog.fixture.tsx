import { FEATURE_TIPS } from '../../../../shared/feature-education/feature-tips'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { CliSetupTipDialog } from './CliSetupTipDialog'
import { useAppStore } from '@/store'
import { setRendererUiLanguage } from '@/i18n/i18n'

const tip = FEATURE_TIPS.find((item) => item.id === 'orca-cli')
if (!tip) {
  throw new Error('orca-cli feature tip is missing')
}

export const open = defineFixture({
  render: () => (
    <CliSetupTipDialog
      open
      tip={tip}
      primaryBusy={false}
      onOpenChange={() => {}}
      onPrimaryAction={() => {}}
      skillTerminalOpen={false}
      onSkip={() => {}}
    />
  )
})

export const chinese = defineFixture({
  ...open,
  setup: () =>
    useAppStore.setState((state) => ({ settings: { ...state.settings!, uiLanguage: 'zh' } })),
  interact: async () => {
    await setRendererUiLanguage('zh')
    await new Promise((resolve) => setTimeout(resolve, 2500))
  }
})
