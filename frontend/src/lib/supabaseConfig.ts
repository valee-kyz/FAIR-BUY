const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
const FALLBACK_SUPABASE_URL = 'https://npxupboeqajlrkbahevh.supabase.co'
const API_PATH_SUFFIX = /(?:\/functions\/v1(?:\/api)?|\/api)+\/?$/i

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

const configuredProjectUrl = configuredSupabaseUrl || urlFromAnonKey() || FALLBACK_SUPABASE_URL
export const SUPABASE_URL = configuredProjectUrl.replace(API_PATH_SUFFIX, '').replace(/\/+$/, '')
export { SUPABASE_ANON_KEY }

export const SUPABASE_API_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/api`
