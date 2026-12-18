import { cn } from '@/lib/class-names'
import {
  LIST_TABLE_CONTAINER_CLASS,
  LIST_TABLE_HEADER_CLASS
} from '@/lib/list-interaction/list-table-layout'
import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { SkillSharedLinkRow } from './SkillSharedLinkRow'
import type { OwnedSkillShares } from './use-owned-skill-shares'

function matchesQuery(name: string, query: string): boolean {
  return !query || name.toLocaleLowerCase('en-US').includes(query.toLocaleLowerCase('en-US').trim())
}

export function SkillSharedLinksView({
  query,
  shares: { shares, loading, error, busyShareId, revoke, refresh }
}: {
  query: string
  shares: OwnedSkillShares
}): React.JSX.Element {
  const t = useTranslate()
  const visible = useMemo(
    () => shares.filter((share) => matchesQuery(share.name, query)),
    [query, shares]
  )

  if (error) {
    return (
      <p className="rounded-md border border-border p-3 text-xs text-destructive" role="alert">
        {error}
      </p>
    )
  }

  if (loading && shares.length === 0) {
    return (
      <p className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        {t('auto.components.skills.SkillSharedLinksView.loading', 'Loading shared links…')}
      </p>
    )
  }

  if (shares.length === 0) {
    return (
      <p className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        {t(
          'auto.components.settings.shareSkills.noActiveLinks',
          'No active links. Publish a skill bundle from Skills to create one.'
        )}
      </p>
    )
  }

  if (visible.length === 0) {
    return (
      <p className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        {t('auto.components.skills.SkillSharedLinksView.noMatches', 'No links match this search.')}
      </p>
    )
  }

  return (
    <>
      <p className="pb-2 text-xs text-muted-foreground">
        {t(
          'auto.components.settings.shareSkills.activeLinksDescription',
          'Only people with a link can open it. Unshare a link to block future inspection and installs.'
        )}
      </p>
      <div className={cn(LIST_TABLE_CONTAINER_CLASS, 'overflow-hidden')}>
        <div className={cn(LIST_TABLE_HEADER_CLASS, 'flex')} aria-hidden="true">
          <span className="flex-1">{t('skills.table.sharedName', 'Skill / shared link')}</span>
          <span>{t('skills.table.created', 'Created')}</span>
          <span className="w-28" />
        </div>
        <ul className="divide-y divide-border">
          {visible.map((share) => (
            <SkillSharedLinkRow
              key={share.id}
              share={share}
              busy={busyShareId === share.id}
              onRevoke={() => void revoke(share)}
              onDeleted={refresh}
            />
          ))}
        </ul>
      </div>
    </>
  )
}
