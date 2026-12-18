// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { installBodyOverlayAttributes } from './body-overlay-attributes'

let dispose: (() => void) | undefined

afterEach(() => {
  dispose?.()
  document.body.replaceChildren()
  for (const name of document.body.getAttributeNames()) {
    document.body.removeAttribute(name)
  }
})

it('restores the underlying overlay policy when an instant overlay closes and stops observing on disposal', async () => {
  const underlying = document.createElement('div')
  underlying.dataset.slot = 'dialog-overlay'
  document.body.append(underlying)
  dispose = installBodyOverlayAttributes()
  expect(document.body.hasAttribute('data-modal-overlay-open')).toBe(true)
  expect(document.body.hasAttribute('data-modal-overlay-instant')).toBe(false)

  const instant = document.createElement('div')
  instant.dataset.slot = 'dialog-overlay'
  instant.dataset.instant = 'true'
  document.body.append(instant)
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  expect(document.body.hasAttribute('data-modal-overlay-instant')).toBe(true)

  instant.dataset.state = 'closed'
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  expect(document.body.hasAttribute('data-modal-overlay-open')).toBe(true)
  expect(document.body.hasAttribute('data-modal-overlay-instant')).toBe(false)

  underlying.remove()
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  expect(document.body.hasAttribute('data-modal-overlay-open')).toBe(false)

  dispose()
  instant.dataset.state = 'open'
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  expect(document.body.hasAttribute('data-modal-overlay-open')).toBe(false)
  expect(document.body.hasAttribute('data-modal-overlay-instant')).toBe(false)
})
