import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { MatterBotModelOptions } from './use-matter-bot-model-options'

const DISPATCH_DEFAULT_VALUE = '__default__'
export function MatterSendModelFields({
  modelOptions,
  modelSelection,
  effortSelection,
  onModelChange,
  onEffortChange,
  defaultLabel = '跟随 Bot 默认',
  preserveSession = false
}: {
  modelOptions: MatterBotModelOptions
  modelSelection: string
  effortSelection: string
  onModelChange: (value: string) => void
  onEffortChange: (value: string) => void
  defaultLabel?: string
  preserveSession?: boolean
}): React.JSX.Element {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label variant="dialog-field">模型</Label>
        <Select value={modelSelection} onValueChange={onModelChange}>
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DISPATCH_DEFAULT_VALUE}>
              {!preserveSession && modelOptions.defaultModelLabel
                ? `${defaultLabel}（${modelOptions.defaultModelLabel}）`
                : defaultLabel}
            </SelectItem>
            {modelOptions.models.map((choice) => (
              <SelectItem key={choice.id} value={choice.id}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label variant="dialog-field">推理强度</Label>
        <Select
          value={effortSelection}
          onValueChange={onEffortChange}
          disabled={modelOptions.effortChoices.length === 0}
        >
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DISPATCH_DEFAULT_VALUE}>
              {preserveSession
                ? '保留会话当前设置'
                : modelOptions.defaultEffortLabel
                  ? `跟随默认（${modelOptions.defaultEffortLabel}）`
                  : modelOptions.effortChoices.length === 0
                    ? '该模型无独立推理强度选项'
                    : '跟随默认'}
            </SelectItem>
            {modelOptions.effortChoices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
