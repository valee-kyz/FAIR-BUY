import { useEffect, useState } from 'react'

let scrollLockDepth = 0
let savedBodyOverflow = ''
let savedBodyPaddingRight = ''

function lockBodyScroll() {
  if (scrollLockDepth === 0) {
    savedBodyOverflow = document.body.style.overflow
    savedBodyPaddingRight = document.body.style.paddingRight
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`
  }
  scrollLockDepth += 1
}

function unlockBodyScroll() {
  if (scrollLockDepth <= 0) return
  scrollLockDepth -= 1
  if (scrollLockDepth === 0) {
    document.body.style.overflow = savedBodyOverflow
    document.body.style.paddingRight = savedBodyPaddingRight
  }
}

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    lockBodyScroll()
    return unlockBodyScroll
  }, [active])
}

export function useDelayedPending(active: boolean, delay = 150) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!active) {
      setVisible(false)
      return
    }
    const timer = window.setTimeout(() => setVisible(true), delay)
    return () => window.clearTimeout(timer)
  }, [active, delay])
  return visible
}

export function OverlaySkeleton({
  rows = 3,
  compact = false,
}: {
  rows?: number
  compact?: boolean
}) {
  return (
    <div role="status" aria-live="polite" aria-label="Loading" className={compact ? 'space-y-2' : 'space-y-3'}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={`rounded-xl border border-slate-100 bg-white ${compact ? 'p-2.5' : 'p-3'}`}>
          <div className="h-2.5 w-2/3 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none" />
          <div className="mt-2 h-2 w-full animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none" />
          {!compact && (
            <div className="mt-2 h-2 w-4/5 animate-pulse rounded-full bg-slate-100 motion-reduce:animate-none" />
          )}
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  )
}
