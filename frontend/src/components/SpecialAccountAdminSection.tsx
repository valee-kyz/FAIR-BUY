import { useEffect, useState } from 'react'
import { Check, Copy, KeyRound, MinusCircle, Plus, ShieldCheck, X } from 'lucide-react'
import { api, formatDate } from '../lib/api'
import type { SpecialAccountPin, UserRole } from '../lib/types'

interface MemberOption {
  id: string
  fullName: string
  email: string
  role: UserRole
  specialAccountUnlocked: boolean
}

export default function SpecialAccountAdminSection({
  token,
  users,
}: {
  token: string
  users: MemberOption[]
}) {
  const [pins, setPins] = useState<SpecialAccountPin[]>([])
  const [targetUserId, setTargetUserId] = useState('')
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, string>>({})
  const [latestPinId, setLatestPinId] = useState('')
  const [busy, setBusy] = useState(false)
  const [busyPinId, setBusyPinId] = useState('')
  const [deductUserId, setDeductUserId] = useState('')
  const [deductAmount, setDeductAmount] = useState('')
  const [deductReason, setDeductReason] = useState('')
  const [deductBusy, setDeductBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const eligibleUsers = users.filter((user) => user.role !== 'ADMIN')

  async function loadPins() {
    const data = await api<{ pins: SpecialAccountPin[] }>('/admin/special-account-pins', token)
    setPins(data.pins)
    setAssignmentDrafts(Object.fromEntries(data.pins.map((pin) => [
      pin.id,
      pin.assignedUserId ?? '',
    ])))
  }

  useEffect(() => {
    let active = true
    api<{ pins: SpecialAccountPin[] }>('/admin/special-account-pins', token)
      .then(({ pins: entries }) => {
        if (!active) return
        setPins(entries)
        setAssignmentDrafts(Object.fromEntries(entries.map((pin) => [
          pin.id,
          pin.assignedUserId ?? '',
        ])))
      })
      .catch((issue: unknown) => {
        if (active) setError(issue instanceof Error ? issue.message : 'PINs could not be loaded.')
      })
    return () => {
      active = false
    }
  }, [token])

  async function generatePin() {
    if (!targetUserId) {
      setError('Choose a user account before generating a PIN.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { pin } = await api<{ pin: { id: string; pin: string } }>('/admin/special-account-pins', token, {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      })
      setLatestPinId(pin.id)
      await loadPins()
      setNotice(`PIN ${pin.pin} generated. Copy it now and provide it to the assigned user.`)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'A PIN could not be generated.')
    } finally {
      setBusy(false)
    }
  }

  async function changePin(pin: SpecialAccountPin, action: 'ASSIGN' | 'REVOKE') {
    const userId = assignmentDrafts[pin.id]
    if (action === 'ASSIGN' && !userId) {
      setError('Choose a user account to assign this PIN.')
      return
    }
    setBusyPinId(pin.id)
    setError('')
    setNotice('')
    try {
      await api(`/admin/special-account-pins/${pin.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(action === 'ASSIGN' ? { action, userId } : { action }),
      })
      await loadPins()
      setNotice(action === 'REVOKE' ? 'PIN revoked.' : 'PIN assigned to the selected user.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The PIN could not be updated.')
    } finally {
      setBusyPinId('')
    }
  }

  async function deductBalance() {
    const amountNgn = Number(deductAmount)
    if (!deductUserId) {
      setError('Choose the member whose Special Account balance to deduct from.')
      return
    }
    if (!Number.isInteger(amountNgn) || amountNgn <= 0) {
      setError('Enter the amount to deduct in whole naira.')
      return
    }
    setDeductBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api<{ balanceNgn: number }>('/admin/special-account/deduct', token, {
        method: 'POST',
        body: JSON.stringify({ userId: deductUserId, amountNgn, reason: deductReason }),
      })
      const member = eligibleUsers.find((user) => user.id === deductUserId)
      setNotice(`₦${amountNgn.toLocaleString('en-NG')} deducted from ${member?.fullName ?? 'member'}'s Special Account. Remaining balance: ₦${result.balanceNgn.toLocaleString('en-NG')}.`)
      setDeductAmount('')
      setDeductReason('')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The deduction could not be completed.')
    } finally {
      setDeductBusy(false)
    }
  }

  async function copyPin(pin: string) {
    try {
      await navigator.clipboard.writeText(pin)
      setNotice('PIN copied to clipboard.')
      setError('')
    } catch {
      setError('Clipboard access is unavailable. Select and copy the PIN manually.')
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><ShieldCheck size={18} /></span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Generate a Special Account PIN</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Each PIN contains three letters and three numbers, is unique to one member, and expires permanently once used to unlock a Special Account.</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="block flex-1 text-xs font-semibold text-slate-700">
            Assign to member
            <select value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} className="form-control mt-2">
              <option value="">Select a member</option>
              {eligibleUsers.filter((user) => !user.specialAccountUnlocked).map((user) => (
                <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>
              ))}
            </select>
          </label>
          <button type="button" disabled={busy || !targetUserId} onClick={() => void generatePin()} className="primary-button self-end">
            <Plus size={15} /> {busy ? 'Generating…' : 'Generate PIN'}
          </button>
        </div>
        {latestPinId && pins.find((pin) => pin.id === latestPinId) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5D9A8] bg-[#F5EBCC] p-4">
            <p className="text-sm font-semibold text-[#0B2545]">
              New PIN: <span className="ml-1 font-mono tracking-[.2em]">{pins.find((pin) => pin.id === latestPinId)?.pin}</span>
            </p>
            <button type="button" onClick={() => {
              const pin = pins.find((entry) => entry.id === latestPinId)?.pin
              if (pin) void copyPin(pin)
            }} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-[#8a6d00]">
              <Copy size={13} className="mr-1 inline" /> Copy PIN
            </button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><MinusCircle size={18} /></span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Deduct Special Account balance</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Remove an amount from a member's Special Account. The deduction is recorded as a withdrawal entry in the member's transaction history.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">
            Member
            <select value={deductUserId} onChange={(event) => setDeductUserId(event.target.value)} className="form-control mt-2">
              <option value="">Select a member</option>
              {eligibleUsers.map((user) => (
                <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Amount to deduct (₦)
            <input
              inputMode="numeric"
              required
              value={deductAmount}
              onChange={(event) => setDeductAmount(event.target.value.replace(/[^0-9]/g, ''))}
              className="form-control mt-2"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
            Reason (optional)
            <input
              maxLength={200}
              value={deductReason}
              onChange={(event) => setDeductReason(event.target.value)}
              placeholder="e.g. Balance adjustment"
              className="form-control mt-2"
            />
          </label>
        </div>
        <button type="button" disabled={deductBusy || !deductUserId || !deductAmount} onClick={() => void deductBalance()} className="primary-button mt-4">
          <MinusCircle size={15} /> {deductBusy ? 'Deducting…' : 'Deduct amount'}
        </button>
      </section>

      {(error || notice) && (
        <div role={error ? 'alert' : 'status'} className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-[#E5D9A8] bg-[#F5EBCC] text-[#8a6d00]'}`}>
          <span>{error || notice}</span>
          <button type="button" onClick={() => { setError(''); setNotice('') }} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Special Account PINs</h2>
          <p className="mt-1 text-xs text-slate-400">{pins.length} generated PIN{pins.length === 1 ? '' : 's'}</p>
        </div>
        {pins.length ? (
          <div className="divide-y divide-slate-100">
            {pins.map((pin) => {
              const unused = !pin.redeemedAt && !pin.revokedAt
              const status = pin.revokedAt ? 'Revoked' : pin.redeemedAt ? 'Redeemed' : 'Unused'
              return (
                <article key={pin.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_1.2fr_auto] lg:items-center">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-slate-500"><KeyRound size={17} /></span>
                    <div>
                      <p className="font-mono text-sm font-bold tracking-[.18em] text-slate-900">{pin.pin}</p>
                      <p className="mt-1 text-[10px] text-slate-400">Created {formatDate(pin.createdAt)}</p>
                    </div>
                    <button type="button" onClick={() => void copyPin(pin.pin)} aria-label={`Copy PIN ${pin.pin}`} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50">
                      <Copy size={14} />
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                    <div className="text-xs">
                      <p className="text-slate-500">Assigned: <span className="font-semibold text-slate-800">{pin.assignedUser?.fullName ?? 'Unassigned'}</span></p>
                      {pin.redeemedByUser && <p className="mt-1 text-slate-500">Redeemed by <span className="font-semibold text-slate-800">{pin.redeemedByUser.fullName}</span></p>}
                    </div>
                    {unused && (
                      <label className="text-[10px] font-semibold text-slate-500">
                        Assign to
                        <select
                          value={assignmentDrafts[pin.id] ?? ''}
                          onChange={(event) => setAssignmentDrafts((current) => ({ ...current, [pin.id]: event.target.value }))}
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs"
                        >
                          <option value="">Select member</option>
                          {eligibleUsers.filter((user) => !user.specialAccountUnlocked).map((user) => (
                            <option key={user.id} value={user.id}>{user.fullName}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="flex items-center gap-3 lg:justify-end">
                    <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${status === 'Unused' ? 'bg-amber-50 text-amber-700' : status === 'Redeemed' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-slate-100 text-slate-500'}`}>
                      {status}
                    </span>
                    {unused && (
                      <>
                        <button type="button" disabled={busyPinId === pin.id || !assignmentDrafts[pin.id]} onClick={() => void changePin(pin, 'ASSIGN')} className="rounded-lg bg-[#F5EBCC] px-3 py-2 text-[10px] font-bold text-[#A67C00] disabled:opacity-50">
                          <Check size={12} className="mr-1 inline" /> Assign
                        </button>
                        <button type="button" disabled={busyPinId === pin.id} onClick={() => void changePin(pin, 'REVOKE')} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 disabled:opacity-50">Revoke</button>
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No Special Account PINs have been generated.</p>
        )}
      </section>
    </div>
  )
}
