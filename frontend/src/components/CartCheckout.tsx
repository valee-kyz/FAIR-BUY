import { useEffect, useState, type FormEvent } from 'react'
import { Banknote, Minus, Package, Plus, ShoppingCart, Trash2, X } from 'lucide-react'
import CatalogImage from './CatalogImage'
import ReceiptInput from './ReceiptInput'
import { formatNaira, validateReceipt } from '../lib/api'
import type { BankDetails, CartEntry, CatalogItem } from '../lib/types'

type PaymentFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY'

const frequencyPeriodOptions: Record<PaymentFrequency, number[]> = {
  DAILY: Array.from({ length: 365 }, (_, index) => index + 1),
  WEEKLY: Array.from({ length: 52 }, (_, index) => index + 1),
  MONTHLY: Array.from({ length: 24 }, (_, index) => index + 1),
}

const frequencyLabel: Record<PaymentFrequency, string> = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
}

export interface CartCheckoutDetails {
  frequency: PaymentFrequency
  periods: number
  senderName: string
  paymentReference: string
  deliveryName: string
  deliveryPhone: string
  deliveryAddress: string
  receipt: File
}

interface CartCheckoutProps {
  open: boolean
  entries: CartEntry[]
  token: string
  bank: BankDetails | null
  busy: boolean
  initialDeliveryName: string
  initialDeliveryPhone: string
  initialDeliveryAddress: string
  onClose: () => void
  onChangeQuantity: (id: string, delta: number) => void
  onRemove: (id: string) => void
  onClear: () => void
  onSubmit: (details: CartCheckoutDetails) => void
}

function ItemSpecs({ item }: { item: CatalogItem }) {
  return (
    <div className="mt-1.5 space-y-0.5 text-[10px] leading-4 text-slate-500">
      <p>Brand: {item.brand} &middot; Model: {item.model} &middot; Category: {item.category}</p>
      <p>Condition: {item.condition}</p>
      {item.color && <p>Color: {item.color}</p>}
      {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
      {item.specs && <p className="whitespace-pre-wrap">Specs: {item.specs}</p>}
    </div>
  )
}

export default function CartCheckout({
  open,
  entries,
  token,
  bank,
  busy,
  initialDeliveryName,
  initialDeliveryPhone,
  initialDeliveryAddress,
  onClose,
  onChangeQuantity,
  onRemove,
  onClear,
  onSubmit,
}: CartCheckoutProps) {
  const [frequency, setFrequency] = useState<PaymentFrequency>('MONTHLY')
  const [periods, setPeriods] = useState(12)
  const [senderName, setSenderName] = useState('')
  const [paymentReference, setPaymentReference] = useState('')
  const [deliveryName, setDeliveryName] = useState(initialDeliveryName)
  const [deliveryPhone, setDeliveryPhone] = useState(initialDeliveryPhone)
  const [deliveryAddress, setDeliveryAddress] = useState(initialDeliveryAddress)
  const [receipt, setReceipt] = useState<File | null>(null)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (initialDeliveryPhone) setDeliveryPhone((current) => current || initialDeliveryPhone)
  }, [initialDeliveryPhone])

  useEffect(() => {
    if (initialDeliveryAddress) setDeliveryAddress((current) => current || initialDeliveryAddress)
  }, [initialDeliveryAddress])

  const cartCount = entries.reduce((sum, entry) => sum + entry.quantity, 0)
  const subtotalNgn = entries.reduce((sum, entry) => sum + entry.item.priceNgn * entry.quantity, 0)
  const totalNgn = entries.reduce((sum, entry) => sum + Math.ceil(entry.item.priceNgn * 1.05) * entry.quantity, 0)
  const surchargeNgn = totalNgn - subtotalNgn
  const perPaymentNgn = entries.reduce((sum, entry) =>
    sum + Math.ceil(Math.ceil(entry.item.priceNgn * 1.05) / periods) * entry.quantity, 0)
  const minimumPaymentNgn = entries.reduce((sum, entry) =>
    sum + Math.floor(Math.ceil(entry.item.priceNgn * 1.05) / periods) * entry.quantity, 0)
  const paymentRange = frequency === 'WEEKLY' && periods === 52
    && minimumPaymentNgn < perPaymentNgn
    ? `${formatNaira(minimumPaymentNgn)}–${formatNaira(perPaymentNgn)}`
    : formatNaira(perPaymentNgn)

  if (!open) return null

  function submitCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (deliveryName.trim().length < 2 || deliveryPhone.trim().length < 7 || deliveryAddress.trim().length < 5) {
      setFormError('Enter a recipient name, valid phone number, and complete delivery address.')
      return
    }
    if (!receipt) {
      setFormError('Upload a receipt for the first installment payment.')
      return
    }
    const receiptProblem = validateReceipt(receipt)
    if (receiptProblem) {
      setFormError(receiptProblem)
      return
    }
    setFormError('')
    onSubmit({ frequency, periods, senderName, paymentReference, deliveryName, deliveryPhone, deliveryAddress, receipt })
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[2px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Cart and checkout"
        onClick={(event) => event.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl sm:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingCart size={17} className="text-[#A67C00]" />
            <h2 className="text-base font-semibold text-slate-900">Cart</h2>
            <span className="rounded-full bg-[#F5EBCC] px-2.5 py-1 text-[10px] font-bold text-[#A67C00]">
              {cartCount} item{cartCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onClear}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-500 transition hover:border-rose-200 hover:text-rose-600 disabled:opacity-50"
              >
                Clear cart
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close cart" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800">
              <X size={19} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {entries.length === 0 ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F5EBCC] text-[#A67C00]">
                  <Package size={21} />
                </span>
                <p className="mt-4 text-sm font-bold text-slate-800">Your cart is empty</p>
                <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-slate-500">
                  Browse the Shop and tap the cart button on any product to add it here.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {entries.map((entry) => (
                <article key={entry.id} className="rounded-2xl border border-slate-100 p-3">
                  <div className="flex gap-3">
                    <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-50">
                      {entry.item.imageUrl ? (
                        <CatalogImage path={entry.item.imageUrl} token={token} alt={`${entry.item.brand} ${entry.item.model}`} className="h-full w-full object-contain" />
                      ) : (
                        <Package size={24} className="text-slate-300" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{entry.item.brand} {entry.item.model}</p>
                          <p className="mt-0.5 text-[11px] font-semibold text-[#A67C00]">{entry.selectedSize || entry.item.inchesOrSize}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRemove(entry.id)}
                          aria-label={`Remove ${entry.item.brand} ${entry.item.model} from cart`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <ItemSpecs item={entry.item} />
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onChangeQuantity(entry.id, -1)}
                            aria-label="Decrease quantity"
                            className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="min-w-6 text-center text-sm font-bold text-slate-800">{entry.quantity}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onChangeQuantity(entry.id, 1)}
                            aria-label="Increase quantity"
                            className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                        <p className="text-sm font-extrabold text-slate-900">{formatNaira(entry.item.priceNgn * entry.quantity)}</p>
                      </div>
                    </div>
                  </div>
                </article>
              ))}

              <div className="space-y-1.5 rounded-2xl bg-[#F5EBCC] px-4 py-3 text-xs">
                <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="font-bold text-slate-800">{formatNaira(subtotalNgn)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">5% plan charge</span><span className="font-bold text-slate-800">{formatNaira(surchargeNgn)}</span></div>
                <div className="flex justify-between border-t border-[#E5D9A8] pt-1.5 text-sm"><span className="font-bold text-slate-700">Grand total</span><span className="font-black text-[#A67C00]">{formatNaira(totalNgn)}</span></div>
              </div>

              <form onSubmit={submitCheckout} className="space-y-4 rounded-2xl border border-slate-100 p-4">
                <h3 className="text-sm font-bold text-slate-900">Checkout — installment plan</h3>
                <label className="block text-xs font-semibold text-slate-700">
                  Delivery recipient name
                  <input required minLength={2} maxLength={150} value={deliveryName} onChange={(event) => setDeliveryName(event.target.value)} className="form-control mt-2" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Delivery phone number
                  <input required type="tel" minLength={7} maxLength={30} value={deliveryPhone} onChange={(event) => setDeliveryPhone(event.target.value)} className="form-control mt-2" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Delivery address
                  <textarea required minLength={5} maxLength={500} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} rows={3} className="form-control mt-2" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Payment frequency
                  <select
                    value={frequency}
                    onChange={(event) => {
                      const nextFrequency = event.target.value as PaymentFrequency
                      setFrequency(nextFrequency)
                      const options = frequencyPeriodOptions[nextFrequency]
                      setPeriods((current) => (options.includes(current) ? current : options[Math.floor(options.length / 2) - 1]))
                    }}
                    className="form-control mt-2"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="DAILY">Daily</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Number of payments
                  <select key={frequency} value={periods} onChange={(event) => setPeriods(Number(event.target.value))} className="form-control mt-2">
                    {frequencyPeriodOptions[frequency].map((option) => (
                      <option key={option} value={option}>{option} {frequencyLabel[frequency]} payments</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center justify-between rounded-xl bg-[#F5EBCC] px-4 py-3 text-xs">
                  <span className="font-medium text-slate-600">{frequency === 'WEEKLY' && periods === 52 ? 'Weekly payment range' : 'Per payment'}</span>
                  <span className="font-bold text-[#A67C00]">{paymentRange}</span>
                </div>
                {bank ? (
                  <div className="rounded-xl border border-slate-200 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-slate-700"><Banknote size={13} className="text-[#A67C00]" /> First payment to {bank.accountName}</p>
                    <p className="mt-1 text-slate-500">{bank.accountNumber} &middot; {bank.bankName}</p>
                    <p className="mt-2 font-bold text-[#A67C00]">First installment: {formatNaira(perPaymentNgn)}</p>
                  </div>
                ) : (
                  <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">Company payment details are unavailable.</p>
                )}
                <label className="block text-xs font-semibold text-slate-700">
                  Sender name
                  <input required minLength={2} maxLength={100} value={senderName} onChange={(event) => setSenderName(event.target.value)} className="form-control mt-2" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Narration
                  <input required minLength={2} maxLength={100} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} className="form-control mt-2" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  First payment receipt
                  <ReceiptInput file={receipt} onFile={setReceipt} className="mt-2" />
                </label>
                {formError && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{formError}</p>}
                <button type="submit" disabled={busy || !receipt || !bank} className="primary-button w-full">
                  {busy ? 'Submitting…' : 'Submit order for review'} <Plus size={14} />
                </button>
                <p className="text-[10px] leading-4 text-slate-400">
                  Each unit in the cart is submitted as its own installment plan request for Admin review.
                </p>
              </form>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
