import { useEffect } from 'react'

const LIMIT = 10 * 60_000

/** Keep the screen on while `on`. Ten minutes without a change of `key` lets it sleep again, to spare the battery. */
export function useAwake(on: boolean, key: unknown = 0) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let live = true, lock: WakeLockSentinel | null = null
    const free = () => { live = false; void lock?.release().catch(() => {}) }
    const hold = () => {
      if (!live || document.hidden) return
      // Refused in battery saver: the screen then sleeps as it always did.
      navigator.wakeLock.request('screen').then((l) => { if (live) lock = l; else void l.release().catch(() => {}) }, () => {})
    }
    hold()
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener('visibilitychange', hold)
    const t = setTimeout(free, LIMIT)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', hold); free() }
  }, [on, key])
}
