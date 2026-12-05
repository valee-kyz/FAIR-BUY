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

export function principalAmountPaid(
  paymentAmountNgn: number,
  baseAmountNgn?: number,
  totalPayableAmountNgn?: number,
): number {
  const principalNgn = baseAmountNgn !== undefined
    && totalPayableAmountNgn !== undefined
    && totalPayableAmountNgn > 0
    ? paymentAmountNgn * (baseAmountNgn / totalPayableAmountNgn)
    : paymentAmountNgn / 1.05
  return Math.round(principalNgn * 100) / 100
}

export function calculateInstallmentCredit(principalPaidNgn: number): number {
  return Math.round(principalPaidNgn * SPECIAL_ACCOUNT_CREDIT_RATE * 100) / 100
}

export function calculateAgentPlanCommission(principalPaidNgn: number): number {
  return Math.round(principalPaidNgn * AGENT_COMMISSION_RATE)
}
