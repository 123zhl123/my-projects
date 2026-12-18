import { memo, Suspense, useEffect, useState } from 'react'
import { lazyWithPreload } from '@/app-shell/startup/lazy-with-retry'
import { usePreloadAfterInputQuiet } from '@/app-shell/startup/use-preload-after-input-quiet'
import { ModalBoundary } from '@/app-shell/root-surfaces/app-root-surface-boundaries'
import { shortcutPlatform } from '@/app-shell/chrome/app-window-chrome'
import { getKeybindingContext } from '@/lib/app-commands/app-command-handlers'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { useAppStore } from '@/store'
import { keybindingMatchesAction } from '../../../../shared/keybindings/matching'

const SessionHubModal = lazyWithPreload(() => import('./SessionHubModal'))

export const SessionHubModalHost = memo(function SessionHubModalHost(): React.JSX.Element | null {
  const open = useAppStore((state) => state.activeModal === 'session-hub')
  const [mounted, setMounted] = useState(open)
  usePreloadAfterInputQuiet(SessionHubModal.preload)

  useEffect(() => {
    if (open && !mounted) {
      setMounted(true)
    }
  }, [open, mounted])

  // Renderer fallback when main-process before-input-event does not intercept (web mode or CDP input).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.key === 'Process') {
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('[data-shortcut-recorder-active]') !== null
      ) {
        return
      }
      const store = useAppStore.getState()
      const context = getKeybindingContext(event.target)
      if (
        !keybindingMatchesAction(
          'sessionHub.toggle',
          {
            key: event.key,
            code: event.code,
            altKey: event.altKey,
            metaKey: event.metaKey,
            ctrlKey: event.ctrlKey,
            shiftKey: event.shiftKey
          },
          shortcutPlatform,
          store.keybindings,
          {
            context,
            terminalShortcutPolicy: store.settings?.terminalShortcutPolicy
          }
        )
      ) {
        return
      }
      event.preventDefault()
      if (store.activeModal === 'session-hub') {
        store.closeModal()
      } else {
        store.openModal('session-hub')
      }
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [])

  if (!open && !mounted) {
    return null
  }

  return (
    <Suspense fallback={null}>
      <ModalBoundary boundaryId="modal.session-hub" resetKey={open}>
        <SessionHubModal />
      </ModalBoundary>
    </Suspense>
  )
})
