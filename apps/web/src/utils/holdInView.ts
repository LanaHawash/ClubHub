/**
 * Scrolls to a part of the page and stays there while the parts above it
 * finish loading. It lets go as soon as the person scrolls, taps or types.
 */
export function holdInView(element: HTMLElement) {
  const show = () => element.scrollIntoView({ behavior: 'instant', block: 'start' })
  show()

  const observer = new ResizeObserver(() => {
    if (element.isConnected) show()
  })
  const release = () => {
    observer.disconnect()
    window.clearTimeout(timer)
    for (const name of GESTURES) window.removeEventListener(name, release)
  }
  const timer = window.setTimeout(release, 3000)
  for (const name of GESTURES) window.addEventListener(name, release, { passive: true })
  observer.observe(document.body)
}

const GESTURES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
