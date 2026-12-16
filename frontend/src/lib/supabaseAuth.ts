import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabaseConfig'

let accessToken = ''

function authHeaders(includeBearer = false): Headers {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (SUPABASE_ANON_KEY) headers.set('apikey', SUPABASE_ANON_KEY)
  if (includeBearer && accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
  return headers
}

async function authRequest(path: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}${path}`, init)
  const body = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    payload = {}
  }
  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'msg' in payload &&
      typeof payload.msg === 'string'
        ? payload.msg
        : 'The password reset request could not be completed.'
    throw new Error(message)
  }
  return payload
}

export const supabase = {
  auth: {
    setSession(token: string) {
      accessToken = token
    },

    async resetPasswordForEmail(email: string, options: { redirectTo: string }) {
      await authRequest('/auth/v1/recover', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ email, redirect_to: options.redirectTo }),
      })
    },

    async updateUser(attributes: { password: string }) {
      await authRequest('/auth/v1/user', {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(attributes),
      })
    },
  },
}
