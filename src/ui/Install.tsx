import { useEffect, useState, useSyncExternalStore } from 'react'

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const set = (e: InstallEvent | null) => { offer = e; listeners.forEach((l) => l()) }
// The browser may offer before React has mounted, so listen from the start.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set(e as InstallEvent) })
window.addEventListener('appinstalled', () => set(null))

export function registerOffline() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Offline mode is unavailable', e)))
}

const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
/** iPadOS reports itself as a Mac, but only the iPad has a touch screen. */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const isMacSafari = () => !isApple() && /Mac.*Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent)

/** "Get the app": the browser's own install window where there is one, otherwise the steps to do it by hand. */
export function Install() {
  const event = useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l) }, () => offer)
  const [steps, setSteps] = useState(false)
  const [gone, setGone] = useState(installed)
  useEffect(() => { const h = () => setGone(true); window.addEventListener('appinstalled', h); return () => window.removeEventListener('appinstalled', h) }, [])
  if (gone) return null
  const click = async () => {
    if (!event) return setSteps(!steps)
    await event.prompt()
    await event.userChoice
    set(null) // An offer can be used only once.
  }
  return (
    <div className="install">
      <div><b>Keep Sune on your {matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer'}</b><span>Opens full screen and works offline.</span></div>
      <button className="btn" onClick={click} aria-expanded={event ? undefined : steps}>Get the app</button>
      {steps && <p role="status">{isApple() ? 'Tap the Share button in your browser, then "Add to Home Screen".' : isMacSafari() ? 'In the menu bar choose File, then "Add to Dock".' : 'Open your browser\'s menu and choose "Install app" or "Add to home screen". Chrome and Edge both have it.'}</p>}
    </div>
  )
}
