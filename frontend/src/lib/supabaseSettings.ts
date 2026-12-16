import { api } from './api'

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
    const response = await api<{ content?: string }>('/settings/christmas-marquee')
    return response.content ? parseConfig(response.content) : { ...DEFAULT_CHRISTMAS_MARQUEE }
  } catch {
    return { ...DEFAULT_CHRISTMAS_MARQUEE }
  }
}

export async function saveChristmasMarqueeConfig(
  config: ChristmasMarqueeConfig,
  token: string,
): Promise<void> {
  await api('/admin/settings/christmas-marquee', token, {
    method: 'PUT',
    body: JSON.stringify(config),
  })
}
