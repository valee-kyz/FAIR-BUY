const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const SUPABASE_URL: string =
  configuredSupabaseUrl ||
  // Fallback for builds where the env var was not baked in: derive the
  // project URL from the anon key's `ref` claim instead of fetching
  // relative URLs that always 404 on the static host.
  (() => {
    try {
      const key = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
      if (typeof payload.ref === 'string' && payload.ref) return `https://${payload.ref}.supabase.co`
    } catch {
      /* fall through to empty */
    }
    return ''
  })()
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const configuredApiBase = String(import.meta.env.VITE_API_URL ?? '').trim() ||
  (SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/api` : '') ||
  (import.meta.env.PROD ? 'https://fair-buy.onrender.com' : '')
function resolveApiUrl(base: string): string {
  const normalizedBase = base.replace(/\/+$/, '')
  if (!normalizedBase) {
    return SUPABASE_URL
      ? `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/api`
      : '/api'
  }

  try {
    const parsedBase = new URL(normalizedBase)
    if (parsedBase.hostname.endsWith('.supabase.co')) {
      const path = parsedBase.pathname.replace(/\/+$/, '')
      if (/\/functions\/v1\/api$/i.test(path)) return normalizedBase
      if (/\/functions\/v1$/i.test(path)) return `${normalizedBase}/api`
      if (!path) return `${parsedBase.origin}/functions/v1/api`
      return `${parsedBase.origin}${path}/functions/v1/api`
    }
  } catch {
    // Relative and custom API bases use the standard /api prefix below.
  }

  return `${normalizedBase.replace(/\/api$/i, '')}/api`
}

const API_URL = resolveApiUrl(configuredApiBase)
const AUTH_REQUEST_TIMEOUT_MS = 65_000

function isAuthEndpoint(path: string): boolean {
  const endpoint = path.replace(/^\/api(?=\/)/, '').split('?')[0]
  return endpoint === '/auth/login' ||
    endpoint === '/admin/login' ||
    endpoint === '/auth/register'
}

async function fetchAuthRequest(endpoint: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      AUTH_REQUEST_TIMEOUT_MS,
    )
    const externalSignal = init.signal ?? undefined
    const abortFromCaller = () => controller.abort()
    if (externalSignal?.aborted) controller.abort()
    else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })

    try {
      const response = await fetch(endpoint, { ...init, signal: controller.signal })
      if (attempt === 0 && (response.status === 502 || response.status === 503)) {
        await response.body?.cancel()
        continue
      }
      return response
    } catch (issue) {
      if (externalSignal?.aborted || attempt === 1) throw issue
    } finally {
      globalThis.clearTimeout(timeoutId)
      externalSignal?.removeEventListener('abort', abortFromCaller)
    }
  }
  throw new Error('The authentication request could not be completed.')
}

function apiUrl(path: string): string {
  const base = API_URL.replace(/\/$/, '')
  const endpoint = path.startsWith('/api/') ? path.slice(4) : path
  return `${base}/${endpoint.replace(/^\/+/, '')}`
}

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024

export function validateReceipt(file: File): string | null {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  if (!allowed.includes(file.type)) {
    return 'Receipt must be a JPEG, PNG, WebP image, or PDF.'
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return 'Receipt is too large. Please choose a file 5 MB or smaller.'
  }
  return null
}

export async function api<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  if (SUPABASE_ANON_KEY) headers.set('apikey', SUPABASE_ANON_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const endpoint = apiUrl(path)
  let response: Response
  try {
    const request = { ...init, headers }
    response = isAuthEndpoint(path)
      ? await fetchAuthRequest(endpoint, request)
      : await fetch(endpoint, request)
  } catch {
    throw new ApiError(
      'We could not reach the Fair Buy service. Check your internet connection and try again.',
      0,
    )
  }
  if (response.status === 204) return undefined as T
  const body = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    throw new ApiError(
      `The server could not process the request to ${path} (HTTP ${response.status}). Check your internet connection and try again.`,
      response.status,
    )
  }
  if (!response.ok) {
    const fallback =
      response.status === 404
        ? `The service for ${path} is unavailable right now (HTTP 404). If this keeps happening, contact support.`
        : response.status === 502 || response.status === 503
          ? 'The Fair Buy service is waking up. Please try again in a moment.'
        : 'The request could not be completed.'
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : fallback
    throw new ApiError(message, response.status)
  }
  return payload as T
}

export async function fetchReceipt(path: string, token: string): Promise<string> {
  const headers = new Headers()
  if (SUPABASE_ANON_KEY) headers.set('apikey', SUPABASE_ANON_KEY)
  headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(apiUrl(path), { headers })
  if (!response.ok) {
    const body = await response.text()
    let message = 'Receipt could not be opened.'
    try {
      const payload = JSON.parse(body) as { error?: string }
      if (payload.error) message = payload.error
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, response.status)
  }
  return URL.createObjectURL(await response.blob())
}

export function formatNaira(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(value)
}

// WebKit cannot parse "YYYY-MM-DD HH:mm:ss" (treats it as invalid); normalize
// to the ISO "T" form and fall back to the epoch rather than an Invalid Date,
// which would make Intl formatting throw and white-screen the page.
export function safeDate(value: string | number | Date): Date {
  if (value instanceof Date) return value
  if (typeof value === 'string') {
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value)
      ? value.replace(' ', 'T')
      : value
    const parsed = new Date(normalized)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(safeDate(value))
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(safeDate(value))
}
