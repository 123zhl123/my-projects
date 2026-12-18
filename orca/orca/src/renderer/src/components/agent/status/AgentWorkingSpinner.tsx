import React from 'react'
import { cn } from '@/lib/class-names'
import { observeOffscreenAnimation } from '@/lib/window-activity/offscreen-animation-pause'
import { handleSpinnerAnimationStart } from '@/components/ui/shared-animation-clock'

// Offscreen rings drop their animation; the restart on reveal re-anchors phase via animationstart.
function observeSpinner(el: HTMLSpanElement): () => void {
  return observeOffscreenAnimation(el)
}

// CSS compositor rotation avoids JS input-thread work; callers provide size.
export function AgentWorkingSpinner({ className }: { className?: string }): React.JSX.Element {
  return (
    <span
      ref={observeSpinner}
      data-agent-spinner=""
      className={cn(
        'agent-working-orb relative inline-flex shrink-0 items-center justify-center rounded-full',
        className
      )}
    >
      <span
        aria-hidden="true"
        onAnimationStart={handleSpinnerAnimationStart}
        className="agent-working-spinner agent-working-orb-ring pointer-events-none absolute inset-0 rounded-full"
      />
      <span
        aria-hidden="true"
        className="agent-working-orb-core pointer-events-none relative flex items-center justify-center rounded-full"
      >
        <span className="agent-working-orb-dot block rounded-full" />
      </span>
    </span>
  )
}
