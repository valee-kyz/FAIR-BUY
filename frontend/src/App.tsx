import { useCallback, useEffect, useState } from 'react'
import AdminDashboard from './pages/AdminDashboard'
import AuthPage from './pages/AuthPage'
import Dashboard from './pages/Dashboard'
import { api } from './lib/api'
import type { User } from './lib/types'

const TOKEN_KEY = 'gst_access_token'

function readStoredToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export default function App() {
  const [token, setToken] = useState(readStoredToken)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(Boolean(readStoredToken()))
  const [path, setPath] = useState(window.location.pathname)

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
    const handlePopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const handleUserUpdate = useCallback((updatedUser: User) => setUser(updatedUser), [])

  const signOut = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY)
    setToken('')
    setUser(null)
    window.history.pushState({}, '', '/')
    setPath('/')
  }, [])

  function signIn(accessToken: string, authenticatedUser: User) {
    window.localStorage.setItem(TOKEN_KEY, accessToken)
    setToken(accessToken)
    setUser(authenticatedUser)
    const destination = authenticatedUser.role === 'ADMIN' ? '/admin' : '/dashboard'
    window.history.pushState({}, '', destination)
    setPath(destination)
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f8fa]">
        <div className="flex items-center gap-3 text-sm font-semibold text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#E5D9A8] border-t-[#197b45]" />
          Loading your Fair Buy account…
        </div>
      </main>
    )
  }

  if (token && user) {
    return user.role === 'ADMIN' ? (
      <AdminDashboard token={token} onLogout={signOut} />
    ) : (
      <Dashboard
        token={token}
        initialUser={user}
        onUserUpdate={handleUserUpdate}
        onLogout={signOut}
      />
    )
  }

  return (
    <AuthPage
      key={path.startsWith('/admin') ? 'admin-auth' : 'member-auth'}
      startAdmin={path.startsWith('/admin')}
      onAuthenticated={signIn}
    />
  )
}
