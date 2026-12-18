import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsSearchEntry } from '../search/settings-search'

export function getBrowserSplitSearchEntry(t: Translate = translate): SettingsSearchEntry {
  return {
    title: t('settings.browser.rightSplit.title', 'Open browser pages in a right split'),
    description: t(
      'settings.browser.rightSplit.description',
      'Keep the conversation visible. Reuse the browser pane for new pages.'
    ),
    keywords: [t('settings.browser.rightSplit.keywords', 'browser split right pane chat')]
  }
}
