const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const SUPABASE_URL =
  configuredSupabaseUrl ||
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

export const DEFAULT_CHRISTMAS_MARQUEE = {
  enabled: true,
  message: 'Seasons Greetings',
} as const

const LEGACY_DEFAULT_CHRISTMAS_GREETING =
  'Season Greetings — I wish you a Merry Christmas and a Happy New Year!'

export interface ChristmasMarqueeConfig {
  enabled: boolean
  message: string
}

function settingsUrl(): string {
  if (!SUPABASE_URL) throw new Error('Supabase settings are not configured.')
  return `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/app_settings`
}

function parseConfig(content: string): ChristmasMarqueeConfig {
  try {
    const parsed = JSON.parse(content) as Partial<ChristmasMarqueeConfig>
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_CHRISTMAS_MARQUEE.enabled,
      message: typeof parsed.message === 'string' && parsed.message.trim()
        ? parsed.message === LEGACY_DEFAULT_CHRISTMAS_GREETING
          ? DEFAULT_CHRISTMAS_MARQUEE.message
          : parsed.message
        : DEFAULT_CHRISTMAS_MARQUEE.message,
    }
  } catch {
    return { ...DEFAULT_CHRISTMAS_MARQUEE }
  }
}

export async function loadChristmasMarqueeConfig(): Promise<ChristmasMarqueeConfig> {
  try {
    const response = await fetch(
      `${settingsUrl()}?key=eq.CHRISTMAS_MARQUEE_CONFIG&select=content`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Accept: 'application/json',
        },
      },
    )
    if (!response.ok) return { ...DEFAULT_CHRISTMAS_MARQUEE }
    const rows = await response.json() as { content?: string }[]
    return rows[0]?.content ? parseConfig(rows[0].content) : { ...DEFAULT_CHRISTMAS_MARQUEE }
  } catch {
    return { ...DEFAULT_CHRISTMAS_MARQUEE }
  }
}

export async function saveChristmasMarqueeConfig(
  config: ChristmasMarqueeConfig,
  token: string,
): Promise<void> {
  const response = await fetch(settingsUrl(), {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      key: 'CHRISTMAS_MARQUEE_CONFIG',
      content: JSON.stringify(config),
      updated_at: new Date().toISOString(),
    }),
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || 'The banner settings could not be saved.')
  }
}
