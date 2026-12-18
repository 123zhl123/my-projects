import { botNameColor } from './bot-name-color'
export function BotNameBadge({
  id,
  name,
  color
}: {
  id: string
  name: string
  color?: string
}): React.JSX.Element {
  return (
    <span
      data-bot-name={id}
      className="inline-block rounded-md px-2 py-0.5 text-xs font-medium text-foreground"
      style={{
        backgroundColor: `color-mix(in srgb, ${color ?? botNameColor(id)} 30%, var(--background))`
      }}
    >
      {name}
    </span>
  )
}
