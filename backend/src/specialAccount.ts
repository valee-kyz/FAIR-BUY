import { randomInt } from 'node:crypto'

export const SPECIAL_ACCOUNT_CREDIT_RATE = 0.005
export const AGENT_COMMISSION_RATE = 0.02

const pinCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

export function generateSpecialAccountPin(): string {
  let characters: string[]
  do {
    characters = Array.from({ length: 6 }, () => pinCharacters[randomInt(pinCharacters.length)])
  } while (
    !characters.some((character) => /[A-Z]/.test(character)) ||
    !characters.some((character) => /[0-9]/.test(character))
  )
  return characters.join('')
}

export function calculateInstallmentCredit(amountNgn: number): number {
  return Math.round(amountNgn * SPECIAL_ACCOUNT_CREDIT_RATE * 100) / 100
}

export function calculateAgentPlanCommission(planAmountNgn: number): number {
  return Math.round(planAmountNgn * AGENT_COMMISSION_RATE)
}

// Rewards anchor to the pure item amount, never the 5% plan surcharge. Pass any
// surcharged total or payment and get back its base item portion (pro-rata).
export function baseItemAmount(surchargedNgn: number): number {
  return Math.round((surchargedNgn / 1.05) * 100) / 100
}
