import { SUPABASE_ANON_KEY, SUPABASE_API_URL } from './supabaseConfig'

const API_URL = SUPABASE_API_URL
const AUTH_REQUEST_TIMEOUT_MS = 65_000
const GET_REQUEST_TIMEOUT_MS = 30_000
const GET_RETRY_DELAYS_MS = [250, 500]
const API_ROUTE_PREFIXES = /^(?:(?:\/functions\/v1\/api|\/functions\/v1|\/api)(?=\/|$))+/

function normalizeApiPath(path: string): string {
  const normalizedPath = `/${path.replace(/^\/+/, '').replace(/\/+/g, '/')}`
  const route = normalizedPath
    .replace(API_ROUTE_PREFIXES, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
  return route ? `/${route}` : '/'
}

function isRetryableFetchError(issue: unknown): boolean {
  return issue instanceof TypeError || (issue instanceof Error && issue.name === 'AbortError')
}

function waitBeforeRetry(delayMs: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, delayMs))
}

function isAuthEndpoint(path: string): boolean {
  const endpoint = normalizeApiPath(path).split('?')[0]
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

async function fetchWithGetRetries(endpoint: string, init: RequestInit): Promise<Response> {
  if ((init.method ?? 'GET').toUpperCase() !== 'GET') return fetch(endpoint, init)

  for (let attempt = 0; attempt <= GET_RETRY_DELAYS_MS.length; attempt += 1) {
    const retryDelayMs = GET_RETRY_DELAYS_MS[attempt]
    const controller = new AbortController()
    let timedOut = false
    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, GET_REQUEST_TIMEOUT_MS)
    const externalSignal = init.signal ?? undefined
    const abortFromCaller = () => controller.abort()
    if (externalSignal?.aborted) controller.abort()
    else externalSignal?.addEventListener('abort', abortFromCaller, { once: true })

    let response: Response | undefined
    let requestError: unknown
    let requestFailed = false
    try {
      response = await fetch(endpoint, { ...init, signal: controller.signal })
    } catch (issue) {
      requestFailed = true
      requestError = issue
    } finally {
      globalThis.clearTimeout(timeoutId)
      externalSignal?.removeEventListener('abort', abortFromCaller)
    }

    if (requestFailed) {
      const retryable = timedOut || isRetryableFetchError(requestError)
      if (externalSignal?.aborted || !retryable || retryDelayMs === undefined) {
        throw requestError
      }
      await waitBeforeRetry(retryDelayMs)
      continue
    }

    if (!response) throw new Error('The GET request did not return a response.')
    const transientStatus = response.status === 502 || response.status === 503 || response.status === 504
    if (transientStatus && retryDelayMs !== undefined) {
      await response.body?.cancel()
      await waitBeforeRetry(retryDelayMs)
      continue
    }
    return response
  }

  throw new Error('The GET request retries were exhausted.')
}

function apiUrl(path: string): string {
  const base = API_URL.replace(/\/$/, '')
  return `${base}${normalizeApiPath(path)}`
}

export interface ApiErrorMeta {
  code?: string
  stage?: number
  retryAfterSeconds?: number
  lockedUntil?: string | null
  correlationId?: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly stage?: number
  readonly retryAfterSeconds?: number
  readonly lockedUntil?: string | null
  readonly correlationId?: string

  constructor(
    message: string,
    status: number,
    meta: ApiErrorMeta = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = meta.code
    this.stage = meta.stage
    this.retryAfterSeconds = meta.retryAfterSeconds
    this.lockedUntil = meta.lockedUntil
    this.correlationId = meta.correlationId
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
  if (token) headers.set('Authorization', `Bearer ${token}`)
  else if (SUPABASE_ANON_KEY && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${SUPABASE_ANON_KEY}`)
  }
  if (SUPABASE_ANON_KEY) headers.set('apikey', SUPABASE_ANON_KEY)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const endpoint = apiUrl(path)
  let response: Response
  try {
    const request = { ...init, headers }
    response = isAuthEndpoint(path)
      ? await fetchAuthRequest(endpoint, request)
      : await fetchWithGetRetries(endpoint, request)
  } catch (issue) {
    if (init.signal?.aborted || !isRetryableFetchError(issue)) throw issue
    throw new ApiError(
      'We could not reach the Fair Buy server. Check your internet connection and try again.',
      0,
    )
  }
  if (response.status === 204) return undefined as T
  const body = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    const message = response.ok
      ? `The server returned an invalid response for ${path} (HTTP ${response.status}).`
      : response.status === 404
        ? `The request to ${path} failed (HTTP 404).`
      : `The request to ${path} failed (HTTP ${response.status}).`
    throw new ApiError(
      message,
      response.status,
    )
  }
  if (!response.ok) {
    const fallback =
      response.status === 404
        ? `The service for ${path} is unavailable right now. If this keeps happening, contact support.`
        : response.status === 502 || response.status === 503 || response.status === 504
          ? 'The Fair Buy service is waking up. Please try again in a moment.'
        : `The request could not be completed (HTTP ${response.status}).`
    const serverMessage =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : ''
    const message = response.status === 404
      ? `${serverMessage || fallback} (HTTP 404)`
      : serverMessage || fallback
    const meta: ApiErrorMeta = {}
    if (typeof payload === 'object' && payload !== null) {
      const record = payload as Record<string, unknown>
      if (typeof record.code === 'string') meta.code = record.code
      if (typeof record.stage === 'number') meta.stage = record.stage
      if (typeof record.retryAfterSeconds === 'number') meta.retryAfterSeconds = record.retryAfterSeconds
      if (typeof record.lockedUntil === 'string' || record.lockedUntil === null) meta.lockedUntil = record.lockedUntil as string | null
      if (typeof record.correlationId === 'string') meta.correlationId = record.correlationId
    }
    throw new ApiError(message, response.status, meta)
  }
  return payload as T
}

export async function fetchReceipt(path: string, token: string): Promise<string> {
  // Cloudinary image URLs are public and can be used directly by the browser.
  if (/^https:\/\/res\.cloudinary\.com\//i.test(path)) return path
  const headers = new Headers()
  if (SUPABASE_ANON_KEY) headers.set('apikey', SUPABASE_ANON_KEY)
  headers.set('Authorization', `Bearer ${token}`)
  const response = await fetchWithGetRetries(apiUrl(path), { headers })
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
