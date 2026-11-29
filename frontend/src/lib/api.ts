const API_URL = import.meta.env.VITE_API_URL ?? '/api'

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

export async function api<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(apiUrl(path), { ...init, headers })
  if (response.status === 204) return undefined as T
  const body = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    const message = response.status === 502
      ? 'The Fair Buy API is not running. Start the backend with `npm run dev:backend`, then try again.'
      : `The Fair Buy API returned an invalid response (HTTP ${response.status}).`
    throw new ApiError(message, response.status)
  }
  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
        ? payload.error
        : 'The request could not be completed.'
    throw new ApiError(message, response.status)
  }
  return payload as T
}

export async function fetchReceipt(path: string, token: string): Promise<string> {
  const response = await fetch(apiUrl(path), {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    const body = await response.text()
    let message = 'Receipt could not be opened.'
    try {
      const payload = JSON.parse(body) as { error?: string }
      if (payload.error) message = payload.error
    } catch {
      if (response.status === 502) message = 'The Fair Buy API is not running.'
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

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}
