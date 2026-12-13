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
  const [iosGuideOpen, setIosGuideOpen] = useState(false)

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

  useEffect(() => {
    if (!triggered || !promptEvent || isIos()) return
    void promptEvent.prompt()
      .then(() => promptEvent.userChoice)
      .then((choice) => {
        setPromptEvent(null)
        if (choice.outcome === 'accepted') {
          markInstalled()
          setInstalled(true)
        }
      })
  }, [promptEvent, triggered])

  useEffect(() => {
    if (triggered && isIos()) setIosGuideOpen(true)
  }, [triggered])

  if (installed) return null
  if (!triggered && !promptEvent && !isIos()) return null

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
    if (isIos()) setIosGuideOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 transition hover:border-[#C9A227] hover:text-[#A67C00]"
      >
        <MonitorDown size={14} />
        Install app
      </button>
      {iosGuideOpen && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
          <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="ios-install-title" className="text-lg font-semibold text-slate-950">Install Fair Buy on iPhone or iPad</h2>
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-6 text-slate-600">
              <li>Open this page in Safari or Chrome on iOS.</li>
              <li>Tap the browser menu or Share button.</li>
              <li>Choose <strong>Add to Home Screen</strong>, then tap Add.</li>
            </ol>
            <button type="button" onClick={() => setIosGuideOpen(false)} className="primary-button mt-6 w-full">Close</button>
          </section>
        </div>
      )}
    </>
  )
}
