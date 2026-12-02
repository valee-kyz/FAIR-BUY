import { useEffect, useState } from 'react'
import { MonitorDown } from 'lucide-react'

const INSTALLED_FLAG = 'gst_app_installed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type NavigatorWithStandalone = Navigator & { standalone?: boolean }

function isRunningInstalled(): boolean {
  try {
    if (window.localStorage.getItem(INSTALLED_FLAG) === '1') return true
  } catch {
    /* private browsing keeps no flags */
  }
  const standaloneQuery = window.matchMedia('(display-mode: standalone)').matches
  const fullscreenQuery = window.matchMedia('(display-mode: fullscreen)').matches
  const iosStandalone = (window.navigator as NavigatorWithStandalone).standalone === true
  return standaloneQuery || fullscreenQuery || iosStandalone
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent)
}

// The install action stays hidden unless the visitor arrived through an
// explicit install link (e.g. ?install=1 or an /install path).
function installLinkVisited(): boolean {
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.get('install') === '1') return true
    return url.pathname.replace(/\/+$/, '').endsWith('/install')
  } catch {
    return false
  }
}

function markInstalled() {
  try {
    window.localStorage.setItem(INSTALLED_FLAG, '1')
  } catch {
    /* private browsing keeps no flags */
  }
}

export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isRunningInstalled)
  const [triggered] = useState(installLinkVisited)

  useEffect(() => {
    const handlePrompt = (event: Event) => {
      event.preventDefault()
      if (!isRunningInstalled()) setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const handleInstalled = () => {
      markInstalled()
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

  if (installed || !triggered) return null
  // Without a captured install event there is nothing to trigger except the
  // iOS share sheet, so stay hidden rather than showing a guide.
  if (!promptEvent && !isIos()) return null

  async function install() {
    if (promptEvent) {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      setPromptEvent(null)
      if (choice.outcome === 'accepted') {
        markInstalled()
        setInstalled(true)
      }
      return
    }
    if (isIos()) {
      // iOS Safari has no install API; the share sheet holds "Add to Home Screen".
      try {
        await navigator.share({ url: window.location.href, title: 'Fair Buy' })
      } catch {
        /* user dismissed the share sheet */
      }
    }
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
