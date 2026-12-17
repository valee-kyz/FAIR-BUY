const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const configuredApiBaseUrl = String(import.meta.env.VITE_API_BASE_URL ?? '').trim()
const configuredApiUrl = String(import.meta.env.VITE_API_URL ?? '').trim()
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
const SUPABASE_PROJECT_REF = 'npxupboeqajlrkbahevh'
const SUPABASE_PROJECT_HOST = `${SUPABASE_PROJECT_REF}.supabase.co`
const FALLBACK_SUPABASE_URL = `https://${SUPABASE_PROJECT_HOST}`

function normalizeProjectUrl(value: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== SUPABASE_PROJECT_HOST) return ''
    return FALLBACK_SUPABASE_URL
  } catch {
    return ''
  }
}

function urlFromAnonKey(): string {
  try {
    const encodedPayload = SUPABASE_ANON_KEY.split('.')[1]
    if (!encodedPayload) return ''
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')))
    return payload.ref === SUPABASE_PROJECT_REF
      ? FALLBACK_SUPABASE_URL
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
