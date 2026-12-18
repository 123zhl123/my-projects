import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getBrowserSplitSearchEntry } from './browser-split-search'
import { useTranslate } from '@/i18n/use-translate'

export function BrowserSplitSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const entry = getBrowserSplitSearchEntry(useTranslate())
  const enabled = settings.browserOpenInRightSplit !== false
  return (
    <SearchableSetting {...entry} id="browser-right-split">
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={enabled}
        onChange={() => updateSettings({ browserOpenInRightSplit: !enabled })}
      />
    </SearchableSetting>
  )
}
