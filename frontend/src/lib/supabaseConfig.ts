const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const configuredApiBaseUrl = String(import.meta.env.VITE_API_BASE_URL ?? '').trim()
const configuredApiUrl = String(import.meta.env.VITE_API_URL ?? '').trim()
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
const FALLBACK_SUPABASE_URL = 'https://npxupboeqajlrkbahevh.supabase.co'
const API_PATH_SUFFIX = /(?:\/(?:functions\/v1(?:\/api)?|rest\/v1|auth\/v1|storage\/v1|api))+\/?$/i

function normalizeProjectUrl(value: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    if (url.hostname.endsWith('.netlify.app') || url.hostname.endsWith('.onrender.com')) return ''
    return `${url.origin}${url.pathname}`.replace(API_PATH_SUFFIX, '').replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function urlFromAnonKey(): string {
  try {
    const encodedPayload = SUPABASE_ANON_KEY.split('.')[1]
    if (!encodedPayload) return ''
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.ref === 'string' && payload.ref
      ? `https://${payload.ref}.supabase.co`
      : ''
  } catch {
    return ''
  }
}

const configuredProjectUrl =
  normalizeProjectUrl(configuredSupabaseUrl) ||
  normalizeProjectUrl(configuredApiBaseUrl) ||
  normalizeProjectUrl(configuredApiUrl) ||
  urlFromAnonKey() ||
  FALLBACK_SUPABASE_URL
export const SUPABASE_URL = configuredProjectUrl
export { SUPABASE_ANON_KEY }

export const SUPABASE_API_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/api`
