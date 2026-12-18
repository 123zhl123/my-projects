import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export function MatterSendContentFields({
  sourceCount,
  includeBody,
  includeMessages,
  extraInstruction,
  composed,
  onIncludeBody,
  onIncludeMessages,
  onExtraInstruction
}: {
  sourceCount: number
  includeBody: boolean
  includeMessages: boolean
  extraInstruction: string
  composed: { text: string }
  onIncludeBody: (value: boolean) => void
  onIncludeMessages: (value: boolean) => void
  onExtraInstruction: (value: string) => void
}): React.JSX.Element {
  const [previewOpen, setPreviewOpen] = useState(false)
  return (
    <div className="space-y-3 border-t border-border/80 pt-4">
      <Label variant="dialog-field">发送内容</Label>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
          <Checkbox
            checked={includeBody}
            onCheckedChange={(checked) => onIncludeBody(checked === true)}
          />
          <span>邮件正文</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
          <Checkbox
            checked={includeMessages}
            disabled={sourceCount === 0}
            onCheckedChange={(checked) => onIncludeMessages(checked === true)}
          />
          <span>邮件消息（{sourceCount} 条）</span>
        </label>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="matter-dispatch-extra" variant="dialog-field">
          补充内容（可选）
        </Label>
        <Textarea
          id="matter-dispatch-extra"
          rows={3}
          className="resize-y text-[13px]"
          placeholder="补充你的执行要求、限定范围或期望产出，留空则直接发送勾选的邮件内容…"
          value={extraInstruction}
          onChange={(event) => onExtraInstruction(event.target.value)}
        />
      </div>

      <div>
        <button
          type="button"
          onClick={() => setPreviewOpen((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1 text-2xs font-medium text-muted-foreground hover:text-foreground"
        >
          {previewOpen ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
          预览即将发送的完整文本（{composed.text.length} 字）
        </button>
        {previewOpen ? (
          <pre className="scrollbar-sleek mt-2 max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-foreground/85">
            {composed.text || '（请至少勾选一项内容或填写补充内容）'}
          </pre>
        ) : null}
      </div>
    </div>
  )
}
