import { defineFixture } from '../../component-fixtures/component-fixture'
import { BotNameBadge } from './BotNameBadge'

export const roster = defineFixture({
  width: 760,
  render: () => {
    const injected: unknown = Reflect.get(window, '__orcaBotBadgeSample')
    const samples = Array.isArray(injected)
      ? injected
      : Array.from({ length: 13 }, (_, index) => ({
          id: `local:sample-${index}`,
          name: `验证 Bot ${index + 1}`
        }))
    return (
      <div className="space-y-4 bg-background p-6 text-foreground">
        <h2 className="text-sm font-semibold">Bot 身份底色 · 群聊与私聊保持一致</h2>
        <div className="grid grid-cols-2 gap-4 text-xs text-muted-foreground">
          <span>群聊</span>
          <span>私聊</span>
        </div>
        {samples.flatMap((sample: unknown) => {
          if (
            !sample ||
            typeof sample !== 'object' ||
            !('id' in sample) ||
            !('name' in sample) ||
            typeof sample.id !== 'string' ||
            typeof sample.name !== 'string'
          ) {
            return []
          }
          return [
            <div key={sample.id} className="grid grid-cols-2 gap-4 border-b border-border pb-3">
              <div>
                <BotNameBadge id={sample.id} name={sample.name} />
              </div>
              <div>
                <BotNameBadge id={sample.id} name={sample.name} />
              </div>
            </div>
          ]
        })}
      </div>
    )
  }
})
