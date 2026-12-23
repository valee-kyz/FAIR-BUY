import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import AdminDashboard from './pages/AdminDashboard'
import { ErrorBoundary } from './components/ErrorBoundary'
import SplashIntro from './components/SplashIntro'
import AuthPage, { PasswordRecoveryPage } from './pages/AuthPage'
import Dashboard from './pages/Dashboard'
import { api } from './lib/api'
import type { User } from './lib/types'

const TOKEN_KEY = 'gst_access_token'
const LOGIN_TIMESTAMP_KEY = 'fairbuy_last_login_at'
const LEGACY_LOGIN_TIMESTAMP_KEY = 'gst_login_timestamp'

function readRecoveryToken(): string {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  return params.get('type') === 'recovery' ? params.get('access_token') ?? '' : ''
}

function readStoredToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

function readStoredLoginTimestamp(): string {
  try {
    const stored = window.localStorage.getItem(LOGIN_TIMESTAMP_KEY)
    if (stored) return stored
    const legacy = window.localStorage.getItem(LEGACY_LOGIN_TIMESTAMP_KEY) ?? ''
    if (legacy) window.localStorage.setItem(LOGIN_TIMESTAMP_KEY, legacy)
    return legacy
  } catch {
    return ''
  }
}

export default function App() {
  const [token, setToken] = useState(readStoredToken)
  const [loginTimestamp, setLoginTimestamp] = useState(readStoredLoginTimestamp)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(Boolean(readStoredToken()))
  const [path, setPath] = useState(window.location.pathname)
  const [showExitPrompt, setShowExitPrompt] = useState(false)
  const [recoveryToken, setRecoveryToken] = useState(readRecoveryToken)

  useEffect(() => {
    if (!token) {
      return
    }
    let active = true
    api<{ user: User }>('/auth/me', token)
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser)
      })
      .catch(() => {
        if (!active) return
        window.localStorage.removeItem(TOKEN_KEY)
        setToken('')
        setUser(null)
        setLoading(false)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    if (!token || loginTimestamp) return
    const storedTimestamp = readStoredLoginTimestamp()
    const signedInAt = storedTimestamp || new Date().toISOString()
    if (!storedTimestamp) {
      try {
        window.localStorage.setItem(LOGIN_TIMESTAMP_KEY, signedInAt)
      } catch {
        /* keep the active-session timestamp in memory when storage is unavailable */
      }
    }
    setLoginTimestamp(signedInAt)
  }, [token, loginTimestamp])

  useEffect(() => {
    const handlePopState = () => {
      setPath(window.location.pathname)
      setShowExitPrompt(true)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    const state = window.history.state as { exitGuard?: boolean } | null
    if (!state?.exitGuard) {
      window.history.replaceState({ ...(state ?? {}), exitGuard: true }, '')
      window.history.pushState({ exitGuard: true }, '')
    }
  }, [path, token])

  const stayOnPage = useCallback(() => {
    window.history.pushState({ exitGuard: true }, '')
    setShowExitPrompt(false)
  }, [])

  const exitApp = useCallback(() => {
    setShowExitPrompt(false)
    window.close()
    window.setTimeout(() => window.location.replace('about:blank'), 150)
  }, [])

  const handleUserUpdate = useCallback((updatedUser: User) => setUser(updatedUser), [])

  const signOut = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY)
    window.localStorage.removeItem(LOGIN_TIMESTAMP_KEY)
    window.localStorage.removeItem(LEGACY_LOGIN_TIMESTAMP_KEY)
    setToken('')
    setLoginTimestamp('')
    setUser(null)
    const destination = user?.role === 'ADMIN' ? '/admin/login' : '/'
    window.history.pushState({}, '', destination)
    setPath(destination)
  }, [user])

  const finishRecovery = useCallback(() => {
    setRecoveryToken('')
    window.history.replaceState({}, '', '/')
    setPath('/')
  }, [])

  function signIn(accessToken: string, authenticatedUser: User) {
    const signedInAt = new Date().toISOString()
    window.localStorage.setItem(TOKEN_KEY, accessToken)
    window.localStorage.setItem(LOGIN_TIMESTAMP_KEY, signedInAt)
    window.localStorage.removeItem(LEGACY_LOGIN_TIMESTAMP_KEY)
    setToken(accessToken)
    setLoginTimestamp(signedInAt)
    setUser(authenticatedUser)
    const destination = authenticatedUser.role === 'ADMIN' ? '/admin' : '/dashboard'
    window.history.pushState({}, '', destination)
    setPath(destination)
  }

  const exitDialog = showExitPrompt ? (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-[#0B2545]/70 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-dialog-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#F5EBCC]">
          <LogOut className="h-6 w-6 text-[#8a6d00]" />
        </div>
        <h2 id="exit-dialog-title" className="text-lg font-bold text-[#0B2545]">
          Exit Fair Buy?
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Do you want to exit this page?
        </p>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={stayOnPage}
            className="primary-button flex-1 rounded-xl px-4 py-3 text-sm font-bold"
          >
            No, stay
          </button>
          <button
            type="button"
            onClick={exitApp}
            className="flex-1 rounded-xl border-2 border-[#E5D9A8] bg-white px-4 py-3 text-sm font-bold text-[#0B2545] transition hover:bg-[#F5EBCC]"
          >
            Yes, exit
          </button>
        </div>
      </div>
    </div>
  ) : null

  let screen: ReactNode
  if (loading) {
    screen = (
      <main className="grid min-h-screen place-items-center bg-[#f7f8fa]">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#E5D9A8] border-t-[#C9A227]" />
          Loading your Fair Buy account…
        </div>
      </main>
    )
  } else if (recoveryToken) {
    screen = (
      <PasswordRecoveryPage
        accessToken={recoveryToken}
        onDone={finishRecovery}
      />
    )
  } else if (token && user) {
    screen = (
      <ErrorBoundary>
        {user.role === 'ADMIN' ? (
          <AdminDashboard token={token} onLogout={signOut} />
        ) : (
          <Dashboard
            token={token}
            initialUser={user}
            loginTimestamp={loginTimestamp}
            onUserUpdate={handleUserUpdate}
            onLogout={signOut}
          />
        )}
      </ErrorBoundary>
    )
  } else {
    screen = (
      <AuthPage
        key={path.startsWith('/admin') ? 'admin-auth' : 'member-auth'}
        startAdmin={path.startsWith('/admin')}
        onAuthenticated={signIn}
      />
    )
  }

  return (
    <>
      {screen}
      {exitDialog}
      <SplashIntro />
    </>
  )
}
