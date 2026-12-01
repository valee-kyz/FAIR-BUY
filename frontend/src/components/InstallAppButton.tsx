import { useEffect, useState } from 'react'
import { MonitorDown } from 'lucide-react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type NavigatorWithStandalone = Navigator & { standalone?: boolean }

function isRunningInstalled(): boolean {
  const standaloneQuery = window.matchMedia('(display-mode: standalone)').matches
  const fullscreenQuery = window.matchMedia('(display-mode: fullscreen)').matches
  const iosStandalone = (window.navigator as NavigatorWithStandalone).standalone === true
  return standaloneQuery || fullscreenQuery || iosStandalone
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent)
}

export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isRunningInstalled)

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault()
      if (!isRunningInstalled()) setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const handleInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
    }
    window.addEventListener('beforeinstallprompt', handlePrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handlePrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  if (installed) return null

  async function install() {
    if (promptEvent) {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      setPromptEvent(null)
      if (choice.outcome === 'accepted') setInstalled(true)
      return
    }
    if (isIos()) {
      // iOS Safari has no install API; the share sheet holds "Add to Home Screen".
      try {
        await navigator.share({ url: window.location.href, title: 'Fair Buy' })
      } catch {
        /* user dismissed the share sheet */
      }
      return
    }
    // Desktop browsers surface install via the address-bar/menu icon; hint instead of blocking.
    window.alert('To install, open your browser menu and choose "Install Fair Buy" (or the install icon in the address bar).')
  }

  return (
    <button
      type="button"
      onClick={() => void install()}
      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 transition hover:border-[#C9A227] hover:text-[#A67C00]"
    >
      <MonitorDown size={14} />
      Install app
    </button>
  )
}
