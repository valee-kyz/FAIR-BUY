import { useEffect, useState } from 'react'
import { MonitorDown, X } from 'lucide-react'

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

export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [popupOpen, setPopupOpen] = useState(false)
  const [installed, setInstalled] = useState(isRunningInstalled)

  useEffect(() => {
    if (isRunningInstalled()) {
      setInstalled(true)
      setPromptEvent(null)
      return
    }
    const mediaQueries = ['(display-mode: standalone)', '(display-mode: fullscreen)'].map((query) =>
      window.matchMedia(query),
    )
    const handleDisplayModeChange = () => {
      if (isRunningInstalled()) {
        setInstalled(true)
        setPromptEvent(null)
        setPopupOpen(false)
      }
    }
    const handlePrompt = (event: Event) => {
      event.preventDefault()
      if (!isRunningInstalled()) setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const handleInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
      setPopupOpen(false)
    }
    mediaQueries.forEach((query) => query.addEventListener('change', handleDisplayModeChange))
    window.addEventListener('beforeinstallprompt', handlePrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      mediaQueries.forEach((query) => query.removeEventListener('change', handleDisplayModeChange))
      window.removeEventListener('beforeinstallprompt', handlePrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  if (installed) return null

  async function openPopup() {
    if (promptEvent) {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      setPromptEvent(null)
      if (choice.outcome === 'accepted') setInstalled(true)
      setPopupOpen(false)
      return
    }
    setPopupOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void openPopup()}
        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 transition hover:border-[#197b45] hover:text-[#197b45]"
      >
        <MonitorDown size={14} />
        Install app
      </button>

      {popupOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-title"
            className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <button
              type="button"
              aria-label="Close install instructions"
              onClick={() => setPopupOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={18} />
            </button>
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#edf7ef] text-[#197b45]">
              <MonitorDown size={20} />
            </span>
            <h2 id="install-title" className="mt-4 text-lg font-semibold tracking-tight text-slate-950">
              Install the Fair Buy app
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              Add Fair Buy to your home screen for one-tap access. Follow the steps for your device.
            </p>
            <div className="mt-5 space-y-3 text-sm text-slate-600">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">iPhone &amp; iPad</p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 leading-6">
                  <li>Open this page in Safari.</li>
                  <li>Tap the Share button, then choose <strong>Add to Home Screen</strong>.</li>
                </ol>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Android</p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 leading-6">
                  <li>Open this page in Chrome.</li>
                  <li>Tap the <strong>⋯</strong> menu, then choose <strong>Add to Home screen</strong> (or <strong>Install app</strong>).</li>
                </ol>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Computer</p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 leading-6">
                  <li>In Chrome or Edge, click the install icon in the address bar.</li>
                  <li>Or open the browser menu and choose <strong>Install Fair Buy</strong>.</li>
                </ol>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
