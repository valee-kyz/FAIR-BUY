import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDownLeft, Banknote, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api, formatDate } from '../lib/api'
import type { SpecialAccountTransaction } from '../lib/types'

interface AccountData {
  unlocked: boolean
  balanceNgn: number
  transactions: SpecialAccountTransaction[]
}

const formatSpecialBalance = (amount: number) => new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(amount)

export default function SpecialAccountSection({ token }: { token: string }) {
  const [account, setAccount] = useState<AccountData | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawBusy, setWithdrawBusy] = useState(false)
  const [withdrawNotice, setWithdrawNotice] = useState('')

  const sharedBalanceNgn = account?.balanceNgn ?? 0

  async function loadAccount() {
    const data = await api<AccountData>('/special-account', token, { cache: 'no-store' })
    setAccount(data)
  }

  useEffect(() => {
    let active = true
    const refreshAccount = () => {
      api<AccountData>('/special-account', token, { cache: 'no-store' })
        .then((data) => {
          if (active) setAccount(data)
        })
        .catch((issue: unknown) => {
          if (active) setError(issue instanceof Error ? issue.message : 'Special Account could not be loaded.')
        })
    }
    refreshAccount()
    window.addEventListener('focus', refreshAccount)
    return () => {
      active = false
      window.removeEventListener('focus', refreshAccount)
    }
  }, [token])

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api('/special-account/unlock', token, {
        method: 'POST',
        body: JSON.stringify({ pin }),
      })
      await loadAccount()
      setPin('')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The Special Account could not be unlocked.')
    } finally {
      setBusy(false)
    }
  }

  async function submitWithdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amountNgn = Number(withdrawAmount)
    if (!Number.isSafeInteger(amountNgn) || amountNgn <= 0) {
      setError('Enter a valid withdrawal amount.')
      return
    }
    if (amountNgn > sharedBalanceNgn) {
      setError('Insufficient balance. You can withdraw up to ' + formatSpecialBalance(sharedBalanceNgn) + '.')
      return
    }
    setWithdrawBusy(true)
    setError('')
    setWithdrawNotice('')
    try {
      await api('/withdrawals', token, {
        method: 'POST',
        body: JSON.stringify({ type: 'SPECIAL_ACCOUNT', amountNgn }),
      })
      setWithdrawAmount('')
      setWithdrawNotice('Withdrawal request sent to Admin for approval. The balance is deducted once approved.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The withdrawal request could not be submitted.')
    } finally {
      setWithdrawBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
          <ShieldCheck size={20} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Special Account</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            One shared Special Account for the whole platform. Every confirmed installment payment adds a 0.5% credit on the base product principal paid, excluding the 5% installment markup. Your access stays unlocked after your first valid code.
          </p>
        </div>
      </div>

      {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {!account ? (
        <p className="mt-5 text-sm text-slate-500">Loading Special Account…</p>
      ) : account.unlocked ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
          <div className="rounded-2xl bg-[#0B2545] p-5 text-white">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#F0E3B8]/70">Shared balance</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight">{formatSpecialBalance(account.balanceNgn)}</p>
            <p className="mt-3 flex items-center gap-2 text-xs text-[#F0E3B8]/75">
              <LockKeyhole size={14} /> Unlocked — viewable from any account
            </p>
          </div>
          <div>
            <form onSubmit={submitWithdraw} className="mb-6 rounded-2xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-700">Withdraw from Special Account</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">
                Request a withdrawal against the shared balance. Admin approves it inside the Withdrawal Requests tab; the amount is deducted once released.
              </p>
              {sharedBalanceNgn <= 0 ? (
                <p className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                  Insufficient balance. No funds are available to withdraw yet.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="block flex-1 text-xs font-semibold text-slate-700">
                    Amount (₦)
                    <input
                      type="number"
                      min="1"
                      step="1"
                      max={Math.floor(sharedBalanceNgn)}
                      required
                      value={withdrawAmount}
                      onChange={(event) => setWithdrawAmount(event.target.value)}
                      className="form-control mt-2"
                    />
                  </label>
                  <button disabled={withdrawBusy} className="primary-button sm:w-auto">
                    <Banknote size={15} /> {withdrawBusy ? 'Requesting…' : 'Withdraw'}
                  </button>
                </div>
              )}
              {withdrawNotice && <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">{withdrawNotice}</p>}
            </form>
            <h3 className="text-sm font-semibold text-slate-900">Credit activity</h3>
            {account.transactions.length ? (
              <div className="mt-3 divide-y divide-slate-100">
                {account.transactions.map((transaction) => (
                  <div key={transaction.id} className="flex items-center gap-3 py-3 first:pt-0">
                    <span className={`grid h-9 w-9 place-items-center rounded-full ${transaction.amountNgn < 0 ? 'bg-rose-50 text-rose-600' : 'bg-[#F5EBCC] text-[#A67C00]'}`}>
                      {transaction.amountNgn < 0 ? <Banknote size={16} /> : <ArrowDownLeft size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800">{transaction.amountNgn < 0 ? 'Withdrawal (approved)' : 'Installment principal credit · 0.5%'}</p>
                      <p className="mt-1 text-[10px] text-slate-400">{formatDate(transaction.createdAt)}</p>
                    </div>
                    <span className={`text-sm font-bold ${transaction.amountNgn < 0 ? 'text-rose-600' : 'text-[#A67C00]'}`}>
                      {transaction.amountNgn < 0 ? '-' : '+'}{formatSpecialBalance(Math.abs(transaction.amountNgn))}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Confirmed installment credits will appear here.</p>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={unlock} className="mt-6 max-w-lg">
          <label className="block text-xs font-semibold text-slate-700" htmlFor="special-account-pin">
            6-character access PIN
          </label>
          <div className="relative mt-2">
            <KeyRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="special-account-pin"
              required
              minLength={6}
              maxLength={6}
              pattern="(?=.*[A-Za-z])(?=.*[0-9])[A-Za-z0-9]{6}"
              autoComplete="off"
              value={pin}
              onChange={(event) => setPin(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              className="form-control pl-10 font-mono uppercase tracking-[.2em]"
              aria-describedby="special-account-pin-help"
            />
          </div>
          <p id="special-account-pin-help" className="mt-2 text-xs text-slate-500">Enter the platform access code issued by an administrator. All users see the same shared balance.</p>
          <button type="submit" disabled={busy || pin.length !== 6} className="primary-button mt-4">
            {busy ? 'Unlocking…' : 'Unlock Special Account'}
          </button>
        </form>
      )}
    </section>
  )
}
