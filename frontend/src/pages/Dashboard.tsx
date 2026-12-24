import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowRight,
  Banknote,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  CreditCard,
  ChevronLeft,
  ChevronUp,
  Flame,
  Headset,
  LayoutDashboard,
  KeyRound,
  LogOut,
  LoaderCircle,
  Menu,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Trophy,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import { api, formatDate, formatDateTime, formatNaira, safeDate, validateReceipt } from '../lib/api'
import SpecialAccountSection from '../components/SpecialAccountSection'
import CartCheckout, { type CartCheckoutDetails } from '../components/CartCheckout'
import ReceiptInput from '../components/ReceiptInput'
import CatalogImage from '../components/CatalogImage'
import {
  OverlaySkeleton,
  useBodyScrollLock,
  useDelayedPending,
} from '../components/OverlayFeedback'
import { InstallAppButton } from '../components/InstallAppButton'
import { uploadCloudinaryImage } from '../lib/cloudinary'
import {
  loadChristmasMarqueeConfig,
  type ChristmasMarqueeConfig,
} from '../lib/supabaseSettings'
import type {
  AppNotification,
  BankDetails,
  CartEntry,
  CatalogItem,
  CustomerServiceContact,
  CustomerProfile,
  InstallmentPlan,
  ItemClaim,
  MonthlyPayment,
  PlanRequest,
  TokenPayment,
  User,
  WithdrawalRequest,
} from '../lib/types'

interface DashboardProps {
  token: string
  initialUser: User
  loginTimestamp: string
  onUserUpdate: (user: User) => void
  onLogout: () => void
}

interface TokenPlan {
  id: string
  name: string
  tokens: number
  amountNgn: number
}

function emptyCustomerProfile(userId: string): CustomerProfile {
  return {
    userId,
    gender: '',
    dateOfBirth: '',
    phoneNumber: '',
    residentialAddress: '',
    stateOfOrigin: '',
    maritalStatus: '',
    nextOfKinName: '',
    nextOfKinPhone: '',
    nextOfKinRelationship: '',
    bankAccountName: '',
    bankName: '',
    bankAccountNumber: '',
    agentMarketerCode: '',
  }
}

function AvatarBadge({
  avatarUrl,
  fullName,
  onPreview,
}: {
  avatarUrl?: string | null
  fullName: string
  onPreview?: () => void
}) {
  const content = avatarUrl ? (
    <AvatarImage avatarUrl={avatarUrl} fullName={fullName} className="h-full w-full rounded-full object-cover" />
  ) : (
    <AvatarInitial fullName={fullName} />
  )

  if (!avatarUrl || !onPreview) {
    return (
      <div className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-[#F5EBCC] text-xs font-bold text-[#A67C00] sm:h-9 sm:w-9">
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onPreview}
      aria-label="Preview profile picture"
      className="grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-full bg-[#F5EBCC] text-xs font-bold text-[#A67C00] transition hover:opacity-90 sm:h-9 sm:w-9"
    >
      {content}
    </button>
  )
}

function AvatarImage({
  avatarUrl,
  fullName,
  className,
  fallback,
}: {
  avatarUrl: string
  fullName: string
  className: string
  fallback?: ReactNode
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [avatarUrl])
  if (failed) return fallback ?? <AvatarInitial fullName={fullName} />
  return <img src={avatarUrl} alt="" onError={() => setFailed(true)} className={className} />
}

function AvatarInitial({ fullName }: { fullName: string }) {
  return (
    <>
      {fullName
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()}
    </>
  )
}

function ChristmasGreetingBanner({ message }: { message: string }) {
  return (
    <section
      aria-label={message}
      className="relative mb-4 flex h-9 items-center overflow-hidden rounded-full border border-[#C9A227]/80 bg-[linear-gradient(90deg,#0B2545,#7f1d1d,#0B2545)] px-3 shadow-[0_8px_24px_-16px_rgba(11,37,69,.9)]"
    >
      <div aria-hidden="true" className="pointer-events-none flex shrink-0 items-center gap-1.5">
        <svg viewBox="0 0 48 24" className="h-4 w-7">
          <path d="M24 21C19 15 12 15 7 20C12 11 18 10 24 16C30 10 36 11 41 20C36 15 29 15 24 21Z" fill="#3f7d4a" />
          <g fill="#b91c1c">
            <ellipse cx="24" cy="8" rx="4" ry="8" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(72 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(144 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(216 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(288 24 8)" />
          </g>
          <circle cx="24" cy="8" r="3" fill="#E3C05C" />
        </svg>
        <div className="flex gap-1">
          {[0, 180, 360, 540].map((delay) => (
            <span
              key={delay}
              className="h-1 w-1 animate-pulse rounded-full bg-[#F6D98A] shadow-[0_0_6px_#F6D98A]"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
      </div>
      <div className="christmas-marquee relative mx-2 flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden">
        <div className="christmas-marquee-track flex items-center">
          <span className="whitespace-nowrap text-sm font-semibold tracking-wide text-[#F5D061]">
            {message}
          </span>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none flex shrink-0 items-center gap-1.5">
        <div className="flex gap-1">
          {[540, 360, 180, 0].map((delay) => (
            <span
              key={delay}
              className="h-1 w-1 animate-pulse rounded-full bg-[#F6D98A] shadow-[0_0_6px_#F6D98A]"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
        <svg viewBox="0 0 48 24" className="h-4 w-7">
          <path d="M24 21C19 15 12 15 7 20C12 11 18 10 24 16C30 10 36 11 41 20C36 15 29 15 24 21Z" fill="#3f7d4a" />
          <g fill="#b91c1c">
            <ellipse cx="24" cy="8" rx="4" ry="8" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(72 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(144 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(216 24 8)" />
            <ellipse cx="24" cy="8" rx="4" ry="8" transform="rotate(288 24 8)" />
          </g>
          <circle cx="24" cy="8" r="3" fill="#E3C05C" />
        </svg>
      </div>
    </section>
  )
}

function matchesCatalogSearch(item: CatalogItem, query: string): boolean {
  return [item.brand, item.model, item.category, item.description ?? '', item.specs]
    .some((value) => value.toLowerCase().includes(query))
}

interface TokenTransaction {
  id: string
  planName: string
  tokensPurchased: number
  amountNgn: number
  createdAt: string
}

interface AgentCommission {
  id: string
  amountNgn: number
  createdAt: string
  customerName: string
}

interface ReferredCustomer {
  userId: string
  fullName: string | null
  activationStatus: string | null
  joinedAt: string
}

interface AgentSummary {
  agentCode: string | null
  commissionBalanceNgn: number
  totalEarnedNgn: number
  commissions: AgentCommission[]
  referredCustomers: ReferredCustomer[]
}

type DashboardTab = 'Overview' | 'Shop' | 'Installments' | 'Wallet' | 'Special Account' | 'Profile' | 'Earnings'

type PaymentFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY'

const frequencyPeriodOptions: Record<PaymentFrequency, number[]> = {
  DAILY: Array.from({ length: 365 }, (_, index) => index + 1),
  WEEKLY: Array.from({ length: 52 }, (_, index) => index + 1),
  MONTHLY: Array.from({ length: 24 }, (_, index) => index + 1),
}

function fiftyTwoWeekPaymentAmount(totalPriceNgn: number, periodIndex: number): number {
  if (periodIndex < 0 || periodIndex >= 52) return 0
  const baseAmountNgn = Math.floor(totalPriceNgn / 52)
  return baseAmountNgn + (periodIndex < totalPriceNgn % 52 ? 1 : 0)
}

function fiftyTwoWeekPaymentSum(totalPriceNgn: number, startPeriod: number, count: number): number {
  let sum = 0
  for (let period = startPeriod; period < startPeriod + count; period++) {
    sum += fiftyTwoWeekPaymentAmount(totalPriceNgn, period)
  }
  return sum
}

function countFiftyTwoWeekPayments(totalPriceNgn: number, startPeriod: number, amountNgn: number): number | null {
  if (amountNgn <= 0) return null
  for (let count = 1; startPeriod + count <= 52; count++) {
    if (fiftyTwoWeekPaymentSum(totalPriceNgn, startPeriod, count) === amountNgn) return count
  }
  return null
}

function paymentRangeText(totalPriceNgn: number, frequency: PaymentFrequency, periods: number): string {
  if (frequency === 'WEEKLY' && periods === 52) {
    const minAmountNgn = Math.floor(totalPriceNgn / 52)
    const maxAmountNgn = Math.ceil(totalPriceNgn / 52)
    return minAmountNgn === maxAmountNgn
      ? formatNaira(maxAmountNgn)
      : `${formatNaira(minAmountNgn)}–${formatNaira(maxAmountNgn)}`
  }
  return formatNaira(Math.ceil(totalPriceNgn / periods))
}

function firstInstallmentAmount(totalPriceNgn: number, frequency: PaymentFrequency, periods: number): number {
  return frequency === 'WEEKLY' && periods === 52
    ? fiftyTwoWeekPaymentAmount(totalPriceNgn, 0)
    : Math.ceil(totalPriceNgn / periods)
}

const frequencyLabel: Record<PaymentFrequency, string> = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
}

function scheduleInstallmentAmount(totalPriceNgn: number, periods: number, periodIndex: number): number {
  if (periods <= 0 || totalPriceNgn <= 0) return 0
  const amount = Math.ceil(totalPriceNgn / periods)
  return periodIndex === periods - 1
    ? Math.max(0, totalPriceNgn - amount * (periods - 1))
    : amount
}

function periodLabel(frequency: PaymentFrequency, periodIndex: number): string {
  const position = periodIndex + 1
  if (frequency === 'DAILY') return `Day ${position}`
  if (frequency === 'MONTHLY') {
    const suffix = position === 1 ? 'st' : position === 2 ? 'nd' : position === 3 ? 'rd' : 'th'
    return `${position}${suffix} month`
  }
  const suffix = position === 1 ? 'st' : position === 2 ? 'nd' : position === 3 ? 'rd' : 'th'
  return `${position}${suffix} week`
}

function InstallmentSchedule({
  plan,
  pendingPeriods,
}: {
  plan: InstallmentPlan
  pendingPeriods: number
}) {
  const [open, setOpen] = useState(true)
  const [frequency, setFrequency] = useState<PaymentFrequency>(plan.frequency)
  const [periods, setPeriods] = useState(plan.totalPeriods)
  const [totalAmount, setTotalAmount] = useState(plan.totalPriceNgn)
  const [page, setPage] = useState(1)
  const pageSize = 10
  const periodOptions = frequency === 'DAILY'
    ? Array.from({ length: 365 }, (_, index) => index + 1)
    : frequency === 'WEEKLY'
      ? Array.from({ length: 52 }, (_, index) => index + 1)
      : Array.from({ length: 24 }, (_, index) => index + 1)
  const pageCount = Math.max(1, Math.ceil(periods / pageSize))
  const visiblePage = Math.min(page, pageCount)
  const firstVisiblePeriod = (visiblePage - 1) * pageSize
  const visiblePeriods = Array.from(
    { length: Math.min(pageSize, periods - firstVisiblePeriod) },
    (_, index) => firstVisiblePeriod + index,
  )
  const chosenAmount = periods > 0 ? Math.ceil(totalAmount / periods) : 0
  const clearedAmount = Math.max(0, plan.amountRemittedNgn)
  const paidPeriods = totalAmount > 0 && clearedAmount >= totalAmount
    ? periods
    : chosenAmount > 0
      ? Math.min(periods, Math.floor(clearedAmount / chosenAmount))
      : 0

  function changeFrequency(nextFrequency: PaymentFrequency) {
    setFrequency(nextFrequency)
    const maxPeriods = nextFrequency === 'DAILY' ? 365 : nextFrequency === 'WEEKLY' ? 52 : 24
    setPeriods((current) => Math.min(current, maxPeriods))
    setPage(1)
  }

  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-slate-200">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 bg-[#0B2545] px-4 py-3 text-left text-white"
      >
        <span>
          <span className="block text-xs font-bold">Dynamic payment schedule</span>
          <span className="mt-0.5 block text-[10px] text-[#c8d4e6]">View every split payment and its status</span>
        </span>
        <ChevronDown size={17} className={`shrink-0 text-[#E3C05C] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-300 ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <div className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Plan frequency
                <select
                  value={frequency}
                  onChange={(event) => changeFrequency(event.target.value as PaymentFrequency)}
                  className="form-control mt-1.5 normal-case tracking-normal"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="DAILY">Daily</option>
                </select>
              </label>
              <label className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Choose Amount
                <select
                  value={periods}
                  onChange={(event) => {
                    setPeriods(Number(event.target.value))
                    setPage(1)
                  }}
                  className="form-control mt-1.5 normal-case tracking-normal"
                >
                  {periodOptions.map((period) => (
                    <option key={period} value={period}>
                      {formatNaira(Math.ceil(totalAmount / period))} per payment · {period} {frequency === 'DAILY' ? 'days' : frequency === 'WEEKLY' ? 'weeks' : 'months'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Total plan amount
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={totalAmount}
                  onChange={(event) => setTotalAmount(Math.max(0, Number(event.target.value) || 0))}
                  className="form-control mt-1.5 normal-case tracking-normal"
                />
              </label>
            </div>
            <div className="space-y-2">
              {visiblePeriods.map((periodIndex) => {
                const paid = periodIndex < paidPeriods
                const pending = !paid && periodIndex < paidPeriods + pendingPeriods
                return (
                  <div
                    key={periodIndex}
                    className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3"
                  >
                    <span className={`rounded-full px-2 py-1 text-[9px] font-bold ${paid ? 'bg-[#F5EBCC] text-[#A67C00]' : pending ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-500'}`}>
                      {paid ? 'Paid' : pending ? 'Pending' : 'Unpaid'}
                    </span>
                    <span className="rounded-lg border border-[#E5D9A8] bg-white px-3 py-2 text-center text-sm font-black text-[#0B2545]">
                      {formatNaira(scheduleInstallmentAmount(totalAmount, periods, periodIndex))}
                    </span>
                    <span className="text-right text-[10px] font-bold text-slate-600">{periodLabel(frequency, periodIndex)}</span>
                  </div>
                )
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
              <span className="text-[10px] font-semibold text-slate-500">Page {visiblePage} of {pageCount}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={visiblePage === 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-600 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={visiblePage === pageCount}
                  onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                  className="rounded-lg bg-[#0B2545] px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const TOKEN_ACTIVITY_PAGE_SIZE = 4
const INSTALLMENT_PAGE_SIZE = 2
const PRODUCT_PAGE_SIZE = 12
const OVERVIEW_PRODUCT_PAGE_SIZE = 50

const navigation: { name: DashboardTab; icon: typeof LayoutDashboard }[] = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Shop', icon: ShoppingBag },
  { name: 'Installments', icon: CreditCard },
  { name: 'Wallet', icon: Wallet },
  { name: 'Special Account', icon: KeyRound },
  { name: 'Profile', icon: UserRound },
  { name: 'Earnings', icon: Trophy },
]

function PaginationControls({
  page,
  pageCount,
  onPageChange,
  compact = false,
}: {
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  compact?: boolean
}) {
  if (pageCount <= 1) return null

  return (
    <nav aria-label="Pagination" className={compact ? 'mt-3 flex flex-wrap items-center justify-between gap-2' : 'mt-4 flex items-center justify-end gap-3'}>
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        aria-label="Previous page"
        className={`grid place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${compact ? 'h-7 w-7' : 'h-8 w-8'}`}
      >
        <ChevronLeft size={14} />
      </button>
      <span className={`${compact ? 'text-[10px]' : 'text-xs'} text-slate-500`}>Page {page} of {pageCount}</span>
      <button
        type="button"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
        aria-label="Next page"
        className={`grid place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${compact ? 'h-7 w-7' : 'h-8 w-8'}`}
      >
        <ChevronRight size={14} />
      </button>
    </nav>
  )
}

export default function Dashboard({
  token,
  initialUser,
  loginTimestamp,
  onUserUpdate,
  onLogout,
}: DashboardProps) {
  const [user, setUser] = useState(initialUser)
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null | undefined>(undefined)
  const [now] = useState(() => new Date())
  const [bank, setBank] = useState<BankDetails | null>(null)
  const [customerServiceContact, setCustomerServiceContact] = useState<CustomerServiceContact | null>(null)
  const [dashboardPending, setDashboardPending] = useState(true)
  const [agentSummary, setAgentSummary] = useState<AgentSummary | null>(null)
  const [items, setItems] = useState<CatalogItem[]>([])
  const [plans, setPlans] = useState<InstallmentPlan[]>([])
  const [planRequests, setPlanRequests] = useState<PlanRequest[]>([])
  const [tokenPlans, setTokenPlans] = useState<TokenPlan[]>([])
  const [transactions, setTransactions] = useState<TokenTransaction[]>([])
  const [tokenPurchases, setTokenPurchases] = useState<TokenPayment[]>([])
  const [monthlyPayments, setMonthlyPayments] = useState<MonthlyPayment[]>([])
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([])
  const [monthlyReceipt, setMonthlyReceipt] = useState<File | null>(null)
  const [monthlySenderName, setMonthlySenderName] = useState('')
  const [monthlyReference, setMonthlyReference] = useState('')
  const [withdrawalType, setWithdrawalType] = useState<'ITEM' | 'CASH' | 'SPECIAL_ACCOUNT'>(user.role === 'AGENT' ? 'CASH' : 'ITEM')
  const [withdrawalItemId, setWithdrawalItemId] = useState('')
  const [withdrawalAmount, setWithdrawalAmount] = useState('')
  const [payoutAmount, setPayoutAmount] = useState('')
  const [payoutBusy, setPayoutBusy] = useState(false)
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<'ALL' | 'PENDING' | 'RELEASED' | 'REJECTED'>('ALL')
  const [payoutFromDate, setPayoutFromDate] = useState('')
  const [payoutToDate, setPayoutToDate] = useState('')
  const [shopSearch, setShopSearch] = useState('')
  const [activityPage, setActivityPage] = useState(1)
  const [installmentPage, setInstallmentPage] = useState(1)
  const [productPage, setProductPage] = useState(1)
  const productGridRef = useRef<HTMLDivElement>(null)
  const [showTop, setShowTop] = useState(false)
  const [tab, setTab] = useState<DashboardTab>('Overview')
  const [category, setCategory] = useState('')
  const [categorySearch, setCategorySearch] = useState('')
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false)
  const categoryDropdownRef = useRef<HTMLDivElement>(null)
  const [brand, setBrand] = useState('')
  const [showActivationModal, setShowActivationModal] = useState(false)
  const [profilePreviewUrl, setProfilePreviewUrl] = useState<string | null>(null)
  const [showUnlockPrompt, setShowUnlockPrompt] = useState(false)
  const [activationForm, setActivationForm] = useState(false)
  const [receipt, setReceipt] = useState<File | null>(null)
  const [senderName, setSenderName] = useState('')
  const [reference, setReference] = useState('')
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null)
  const [productModalReady, setProductModalReady] = useState(false)
  const productGateTimerRef = useRef<number | null>(null)
  const [selectedSize, setSelectedSize] = useState('')
  const [cartEntries, setCartEntries] = useState<CartEntry[]>([])
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [planRequestReceipt, setPlanRequestReceipt] = useState<File | null>(null)
  const [planSenderName, setPlanSenderName] = useState('')
  const [planPaymentReference, setPlanPaymentReference] = useState('')
  const [planDeliveryName, setPlanDeliveryName] = useState(user.fullName)
  const [planDeliveryPhone, setPlanDeliveryPhone] = useState('')
  const [planDeliveryAddress, setPlanDeliveryAddress] = useState('')
  const [planRequestSuccess, setPlanRequestSuccess] = useState('')
  const [frequency, setFrequency] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY')
  const [periods, setPeriods] = useState(12)
  const [remittancePlan, setRemittancePlan] = useState<InstallmentPlan | null>(null)
  const [remittanceReceipt, setRemittanceReceipt] = useState<File | null>(null)
  const [buyingTokens, setBuyingTokens] = useState(false)
  const [selectedTokenPlan, setSelectedTokenPlan] = useState<TokenPlan | null>(null)
  const [tokenSenderName, setTokenSenderName] = useState('')
  const [tokenReference, setTokenReference] = useState('')
  const [tokenReceipt, setTokenReceipt] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [customerServiceOpen, setCustomerServiceOpen] = useState(false)
  const [copiedContact, setCopiedContact] = useState('')
  const [contactCopyError, setContactCopyError] = useState('')
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [activeSignInTimestamp, setActiveSignInTimestamp] = useState(() => {
    if (loginTimestamp) return loginTimestamp
    try {
      return window.localStorage.getItem('fairbuy_last_login_at') ?? ''
    } catch {
      return ''
    }
  })
  const [notifOpen, setNotifOpen] = useState(false)
  const [notificationsPending, setNotificationsPending] = useState(true)
  const [tokenRequestsOpen, setTokenRequestsOpen] = useState(false)
  const [selectedWithdrawal, setSelectedWithdrawal] = useState<WithdrawalRequest | null>(null)
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [breakdownPlan, setBreakdownPlan] = useState<InstallmentPlan | null>(null)
  const [itemClaims, setItemClaims] = useState<ItemClaim[]>([])
  const [claimBusy, setClaimBusy] = useState(false)
  const [remitTokenRequest, setRemitTokenRequest] = useState(false)
  const [showReferred, setShowReferred] = useState(false)
  const [marqueeConfig, setMarqueeConfig] = useState<ChristmasMarqueeConfig | null>(null)

  const userCartEntries = cartOwnerId === user.id ? cartEntries : []
  const cartCount = userCartEntries.reduce((sum, entry) => sum + entry.quantity, 0)

  useEffect(() => () => clearProductGateTimer(), [])

  useEffect(() => {
    let storedEntries: CartEntry[] = []
    try {
      const stored = window.localStorage.getItem(`fairbuy_cart_${user.id}`)
      const parsed: unknown = stored ? JSON.parse(stored) : null
      if (Array.isArray(parsed)) {
        storedEntries = parsed.filter((entry): entry is CartEntry =>
          Boolean(entry) && typeof entry === 'object' &&
          typeof (entry as CartEntry).id === 'string' &&
          (entry as CartEntry).item != null &&
          typeof (entry as CartEntry).quantity === 'number')
      }
      window.localStorage.removeItem('gst_cart_v1')
    } catch {
      storedEntries = []
    }
    setCartEntries(storedEntries)
    setCartOwnerId(user.id)
    setCartOpen(false)
  }, [user.id])

  useEffect(() => {
    if (cartOwnerId !== user.id) return
    try {
      window.localStorage.setItem(`fairbuy_cart_${user.id}`, JSON.stringify(cartEntries))
    } catch {
      /* storage unavailable; cart simply stays in memory */
    }
  }, [cartEntries, cartOwnerId, user.id])

  const unreadCount = notifications.filter((item) => !item.readAt).length
  const showSidebarSkeleton = useDelayedPending(dashboardPending)
  const showNotificationSkeleton = useDelayedPending(
    notifOpen && notificationsPending && notifications.length === 0,
  )
  const showSupportSkeleton = useDelayedPending(
    customerServiceOpen && dashboardPending && !customerServiceContact,
  )
  useBodyScrollLock(mobileMenu || notifOpen)

  useEffect(() => {
    let active = true
    async function loadProfile() {
      try {
        const profile = await api<{ user: User; customerProfile: CustomerProfile | null }>('/auth/me', token)
        if (!active) return
        setUser(profile.user)
        setCustomerProfile(profile.customerProfile ?? emptyCustomerProfile(profile.user.id))
        setPlanDeliveryName(profile.user.fullName)
        setPlanDeliveryPhone(profile.customerProfile?.phoneNumber ?? '')
        setPlanDeliveryAddress(profile.customerProfile?.residentialAddress ?? '')
        onUserUpdate(profile.user)
      } catch (issue) {
        if (active) setError(issue instanceof Error ? issue.message : 'Your registration details could not be loaded.')
      } finally {
        if (active) setCustomerProfile((current) => current ?? null)
      }
    }
    void loadProfile()
    return () => {
      active = false
    }
  }, [token, onUserUpdate])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 2000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 300)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    let active = true
    setDashboardPending(true)
    async function load() {
      try {
        const [bankData, contactData, catalog, installmentData, planRequestData, walletData, transactionData, tokenPurchaseData, monthlyData, withdrawalData, claimData, agentSummary] =
          await Promise.all([
            api<BankDetails>('/settings/activation-bank'),
            api<CustomerServiceContact>('/settings/contact'),
            api<{ items: CatalogItem[] }>('/catalog', undefined, { cache: 'no-store' }),
            api<{ plans: InstallmentPlan[] }>('/installments', token),
            api<{ requests: { request: Omit<PlanRequest, 'item'>; item: CatalogItem }[] }>('/plan-requests/mine', token),
            api<{ plans: TokenPlan[] }>('/tokens/plans', token),
            api<{ transactions: TokenTransaction[] }>('/tokens/transactions', token),
            api<{ payments: TokenPayment[] }>('/tokens/purchases', token),
            api<{ payments: MonthlyPayment[] }>('/monthly-payments/mine', token),
            api<{ requests: WithdrawalRequest[] }>('/withdrawals/mine', token),
            api<{ claims: ItemClaim[] }>('/item-claims', token).catch(() => ({ claims: [] as ItemClaim[] })),
            initialUser.role === 'AGENT'
              ? api<AgentSummary>('/agent/summary', token)
              : Promise.resolve(null),
          ])
        if (!active) return
        setBank(bankData)
        setCustomerServiceContact(contactData)
        setAgentSummary(agentSummary)
        const catalogItems = catalog.items.map((item) => ({
          ...item,
          sizeOptions: Array.isArray(item.sizeOptions)
            ? item.sizeOptions.filter((option): option is string => typeof option === 'string')
            : [],
        }))
        setItems(catalogItems)
        setPlans(installmentData.plans)
        setPlanRequests(planRequestData.requests.map(({ request, item }) => ({ ...request, item })))
        setTokenPlans(walletData.plans)
        setTransactions(transactionData.transactions)
        setTokenPurchases(tokenPurchaseData.payments)
        setMonthlyPayments(monthlyData.payments)
        setWithdrawalRequests(withdrawalData.requests)
        setItemClaims(claimData.claims)
      } catch (issue) {
        if (active) setError(issue instanceof Error ? issue.message : 'Your dashboard could not be loaded.')
      } finally {
        if (active) setDashboardPending(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [token, initialUser.role])

  useEffect(() => {
    if (!categoryDropdownOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !categoryDropdownRef.current?.contains(event.target)) {
        setCategoryDropdownOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCategoryDropdownOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [categoryDropdownOpen])

  useEffect(() => {
    setProductPage(1)
  }, [category, brand, categorySearch, shopSearch, submittedSearch, tab])

  const activationStatus = user.activationStatus
  useEffect(() => {
    if (activationStatus === 'APPROVED') return
    let active = true
    const interval = setInterval(() => {
      void (async () => {
        try {
          const profile = await api<{ user: User }>('/auth/me', token)
          if (active && profile.user.activationStatus !== activationStatus) {
            setUser(profile.user)
            onUserUpdate(profile.user)
            if (profile.user.activationStatus === 'APPROVED') {
              playCelebrationChime()
              setNotice('Your account has been activated. Welcome to Fair Buy!')
            }
          }
        } catch {
          /* keep polling; a missed check is retried on the next tick */
        }
      })()
    }, 15000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [activationStatus, token, onUserUpdate])

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>()
    for (const item of items) {
      if (!item.inStock) continue
      const name = item.category.trim()
      if (!name) continue
      const key = name.toLowerCase()
      const existing = counts.get(key)
      if (existing) existing.count += 1
      else counts.set(key, { name, count: 1 })
    }
    return [...counts.values()]
      .sort((left, right) => left.name.localeCompare(right.name))
  }, [items])
  const popularCategories = useMemo(
    () => [...categoryCounts]
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
      .slice(0, 3),
    [categoryCounts],
  )
  const filteredCategoryCounts = categoryCounts.filter(({ name }) =>
    name.toLowerCase().includes(categorySearch.trim().toLowerCase()),
  )
  const visibleItems = useMemo(
    () => items.filter((item) =>
      (!category || item.category.trim().toLowerCase() === category.toLowerCase()) && (!brand || item.brand === brand),
    ),
    [items, category, brand],
  )
  const brands = useMemo(
    () => {
      const query = categorySearch.trim().toLowerCase()
      return [...new Set(items
        .filter((item) => query
          ? matchesCatalogSearch(item, query)
          : !category || item.category.trim().toLowerCase() === category.toLowerCase())
        .map((item) => item.brand))]
    },
    [items, category, categorySearch],
  )
  const availableWithdrawalItems = items.filter((item) => item.inStock)
  const marketItems = useMemo(() => {
    const categoryQuery = categorySearch.trim().toLowerCase()
    const liveQuery = shopSearch.trim().toLowerCase()
    let results = categoryQuery
      ? items.filter((item) => matchesCatalogSearch(item, categoryQuery))
      : visibleItems
    if (categoryQuery && brand) results = results.filter((item) => item.brand === brand)
    if (liveQuery) {
      const query = (submittedSearch || liveQuery).toLowerCase()
      results = results.filter((item) => matchesCatalogSearch(item, query))
    }
    return results
  }, [items, visibleItems, categorySearch, shopSearch, submittedSearch])
  const productItems = tab === 'Shop' || categorySearch.trim()
    ? marketItems
    : category
      ? visibleItems.filter((item) => item.inStock)
      : visibleItems
  const showcaseItems = useMemo(
    () => items
      .filter((item) => item.inStock)
      .sort(() => Math.random() - 0.5)
      .slice(0, 8),
    [items],
  )
  const showcaseCopies = showcaseItems.length
    ? Math.max(2, Math.ceil(1600 / (156 * showcaseItems.length)) + 1)
    : 0
  const productPageSize = tab === 'Overview' && !categorySearch.trim() ? OVERVIEW_PRODUCT_PAGE_SIZE : PRODUCT_PAGE_SIZE
  const productPageCount = Math.max(1, Math.ceil(productItems.length / productPageSize))
  const currentProductPage = Math.min(productPage, productPageCount)
  const paginatedProductItems = productItems.slice(
    (currentProductPage - 1) * productPageSize,
    currentProductPage * productPageSize,
  )
  function selectCategory(nextCategory: string) {
    setCategory(nextCategory)
    setBrand('')
    setCategorySearch('')
    setCategoryDropdownOpen(false)
  }
  function changeProductPage(nextPage: number) {
    setProductPage(nextPage)
    window.requestAnimationFrame(() => {
      productGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }
  const activePlans = plans.filter((plan) => plan.status === 'ACTIVE')
  const installmentRows = tab === 'Overview' ? activePlans : plans
  const installmentPageCount = Math.max(1, Math.ceil(installmentRows.length / INSTALLMENT_PAGE_SIZE))
  const visibleInstallmentPage = Math.min(installmentPage, installmentPageCount)
  const visibleInstallments = installmentRows.slice(
    (visibleInstallmentPage - 1) * INSTALLMENT_PAGE_SIZE,
    visibleInstallmentPage * INSTALLMENT_PAGE_SIZE,
  )
  const activityPageCount = Math.max(1, Math.ceil(transactions.length / TOKEN_ACTIVITY_PAGE_SIZE))
  const visibleActivityPage = Math.min(activityPage, activityPageCount)
  const visibleTransactions = transactions.slice(
    (visibleActivityPage - 1) * TOKEN_ACTIVITY_PAGE_SIZE,
    visibleActivityPage * TOKEN_ACTIVITY_PAGE_SIZE,
  )
  const tokenRequests = useMemo(
    () =>
      plans
        .flatMap((plan) =>
          plan.remittances
            .filter((entry) => entry.tokenRequested)
            .map((entry) => ({ remittance: entry, plan })),
        )
        .sort((a, b) => safeDate(b.remittance.createdAt).getTime() - safeDate(a.remittance.createdAt).getTime()),
    [plans],
  )
  const remittanceInfo = useMemo(() => {
    if (!remittancePlan) return null
    const pendingTotal = remittancePlan.remittances
      .filter((entry) => entry.status === 'PENDING')
      .reduce((sum, entry) => sum + entry.amountNgn, 0)
    const remaining = Math.max(0, remittancePlan.totalPriceNgn - remittancePlan.amountRemittedNgn - pendingTotal)
    const isFiftyTwoWeekPlan = remittancePlan.frequency === 'WEEKLY' && remittancePlan.totalPeriods === 52
    const pendingPeriods = isFiftyTwoWeekPlan && pendingTotal > 0
      ? countFiftyTwoWeekPayments(remittancePlan.totalPriceNgn, remittancePlan.periodsPaid, pendingTotal)
      : 0
    const nextPeriodIndex = remittancePlan.periodsPaid + (pendingPeriods ?? 0)
    const unit = isFiftyTwoWeekPlan && pendingPeriods !== null
      ? fiftyTwoWeekPaymentAmount(remittancePlan.totalPriceNgn, nextPeriodIndex)
      : remittancePlan.amountPerPeriodNgn
    const maxUnits = Math.max(1, Math.min(Math.floor(remaining / unit), remittancePlan.totalPeriods - remittancePlan.periodsPaid))
    return { unit, pendingTotal, remaining, maxUnits }
  }, [remittancePlan])
  const agentCommissions = agentSummary?.commissions ?? []
  const pendingPayoutNgn = withdrawalRequests
    .filter((request) => request.status === 'PENDING')
    .reduce((sum, request) => sum + request.amountNgn, 0)
  const availableCommissionNgn = Math.max(0, (user.commissionBalanceNgn ?? 0) - pendingPayoutNgn)
  const payoutRequests = withdrawalRequests.filter((request) => request.type === 'CASH')
  const filteredPayoutRequests = payoutRequests.filter((request) => {
    if (payoutStatusFilter !== 'ALL' && request.status !== payoutStatusFilter) return false
    if (payoutFromDate && safeDate(request.createdAt) < new Date(`${payoutFromDate}T00:00:00`)) return false
    if (payoutToDate && safeDate(request.createdAt) > new Date(`${payoutToDate}T23:59:59.999`)) return false
    return true
  })
  const payoutFiltersActive = payoutStatusFilter !== 'ALL' || payoutFromDate || payoutToDate
  const referredCustomers = agentSummary?.referredCustomers ?? []
  const totalEarnedNgn = agentSummary?.totalEarnedNgn ?? 0
  const isAgent = user.role === 'AGENT'
  const navItems = isAgent
    ? navigation.filter((entry) => entry.name !== 'Shop')
    : navigation.filter((entry) => entry.name !== 'Earnings')
  const approved = user.activationStatus === 'APPROVED'
  const monthlyDue = approved && user.monthlyChargeDueAt
    ? safeDate(user.monthlyChargeDueAt).getTime() <= Date.now()
    : false
  const monthlyPaymentPending = monthlyPayments.some((payment) => payment.status === 'PENDING')

  function updateUser(next: User) {
    setUser(next)
    onUserUpdate(next)
  }

  function requireActivation(): boolean {
    if (approved) return true
    setShowActivationModal(true)
    return false
  }

  function requireCartActivation(): boolean {
    if (token && approved) return true
    setShowUnlockPrompt(true)
    return false
  }

  function openActivationPayment() {
    setShowUnlockPrompt(false)
    setTab('Wallet')
    setShowActivationModal(true)
  }

  function openTab(nextTab: DashboardTab) {
    if (
      !approved &&
      (nextTab === 'Installments' || nextTab === 'Wallet' || nextTab === 'Special Account' || nextTab === 'Earnings')
    ) {
      setShowActivationModal(true)
      return
    }
    setTab(nextTab)
  }

  useEffect(() => {
    if (approved) setShowActivationModal(false)
  }, [approved])

  async function fetchNotifications() {
    setNotificationsPending(true)
    try {
      const data = await api<{
        notifications: (AppNotification & { updatedAt?: string | null })[]
        timestamp?: string
        signed_in_at?: string
      }>('/notifications', token)
      const signedInAt =
        loginTimestamp ||
        activeSignInTimestamp ||
        data.signed_in_at ||
        data.timestamp ||
        new Date().toISOString()
      setActiveSignInTimestamp(signedInAt)
      let welcomeSeen = false
      setNotifications(data.notifications.filter((item) => {
        const isWelcome = item.title.trim().toLowerCase() === 'welcome' ||
          item.body.trim().toLowerCase() === 'you are welcome to fair-buy'
        if (!isWelcome) return true
        if (welcomeSeen) return false
        welcomeSeen = true
        return true
      }).map((item) => (
        item.title.trim().toLowerCase() === 'welcome' ||
        item.body.trim().toLowerCase() === 'you are welcome to fair-buy'
          ? { ...item, createdAt: signedInAt, updatedAt: signedInAt }
          : item
      )))
    } catch {
      /* the bell simply shows nothing when messages cannot load */
    } finally {
      setNotificationsPending(false)
    }
  }

  useEffect(() => {
    void fetchNotifications()
  }, [token])

  useEffect(() => {
    let active = true
    const refreshMarqueeConfig = () => {
      if (document.visibilityState === 'hidden') return
      void loadChristmasMarqueeConfig()
        .then((config) => {
          if (active) setMarqueeConfig(config)
        })
        .catch((issue) => {
          if (active) console.error('Christmas marquee settings could not be loaded:', issue)
        })
    }
    refreshMarqueeConfig()
    const interval = window.setInterval(refreshMarqueeConfig, 10_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (!notifOpen) return
    const unread = notifications.filter((item) => !item.readAt).map((item) => item.id)
    if (!unread.length) return
    void (async () => {
      try {
        await api('/notifications/read', token, { method: 'POST', body: JSON.stringify({ ids: unread }) })
        setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })))
      } catch {
        /* leave unread on failure; retried next open */
      }
    })()
  }, [notifOpen, token])

  useEffect(() => {
    let active = true
    const interval = setInterval(() => {
      void (async () => {
        try {
          const [installmentData, planRequestData] = await Promise.all([
            api<{ plans: InstallmentPlan[] }>('/installments', token),
            api<{ requests: { request: Omit<PlanRequest, 'item'>; item: CatalogItem }[] }>('/plan-requests/mine', token),
          ])
          if (!active) return
          setPlans(installmentData.plans)
          setPlanRequests(planRequestData.requests.map(({ request, item }) => ({ ...request, item })))
        } catch {
          /* keep polling; a missed refresh is retried on the next tick */
        }
      })()
    }, 15000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [token])

  async function submitActivation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!receipt) {
      setError('Select a receipt image to continue.')
      return
    }
    const receiptProblem = validateReceipt(receipt)
    if (receiptProblem) {
      setError(receiptProblem)
      return
    }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('senderName', senderName)
    form.set('paymentReference', reference)
    form.set('receipt', receipt)
    try {
      await api('/activations/submit', token, { method: 'POST', body: form })
      updateUser({ ...user, activationStatus: 'PENDING_APPROVAL' })
      setActivationForm(false)
      playSuccessChime()
      setNotice('Payment receipt submitted. We’ll notify you as soon as it has been reviewed.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your receipt could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  async function submitMonthlyPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!monthlyReceipt) {
      setError('Select a receipt image to continue.')
      return
    }
    const monthlyReceiptProblem = validateReceipt(monthlyReceipt)
    if (monthlyReceiptProblem) {
      setError(monthlyReceiptProblem)
      return
    }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('senderName', monthlySenderName)
    form.set('paymentReference', monthlyReference)
    form.set('receipt', monthlyReceipt)
    try {
      const result = await api<{ payment: MonthlyPayment }>('/monthly-payments/submit', token, {
        method: 'POST',
        body: form,
      })
      setMonthlyPayments((current) => [result.payment, ...current])
      setNotice('Monthly payment receipt submitted. Access will resume after Admin approval.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Monthly payment could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  async function refreshMonthlyStatus() {
    setBusy(true)
    setError('')
    try {
      const [profile, payments] = await Promise.all([
        api<{ user: User }>('/auth/me', token),
        api<{ payments: MonthlyPayment[] }>('/monthly-payments/mine', token),
      ])
      updateUser(profile.user)
      setMonthlyPayments(payments.payments)
      if (profile.user.monthlyChargeDueAt && safeDate(profile.user.monthlyChargeDueAt) > new Date()) {
        setNotice('Payment approved. Your account access has been restored.')
      } else {
        setNotice('Your receipt is still awaiting Admin review.')
      }
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Payment status could not be refreshed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitItemClaim(plan: InstallmentPlan) {
    setClaimBusy(true)
    setError('')
    try {
      const result = await api<{ claim: ItemClaim }>('/item-claims', token, {
        method: 'POST',
        body: JSON.stringify({ planId: plan.id }),
      })
      setItemClaims((current) => [result.claim, ...current.filter((entry) => entry.planId !== plan.id)])
      setNotice('Your item claim has been sent to Admin. Keep your payment history handy — it stays on file.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your item claim could not be submitted.')
    } finally {
      setClaimBusy(false)
    }
  }

  async function submitWithdrawal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amountNgn = Number(withdrawalAmount)
    if (withdrawalType === 'ITEM' && !withdrawalItemId) {
      setError('Choose an available item for your item withdrawal.')
      return
    }
    if (!Number.isSafeInteger(amountNgn) || amountNgn <= 0) {
      setError('Enter a valid withdrawal amount.')
      return
    }
    if (withdrawalType === 'CASH' && amountNgn > availableCommissionNgn) {
      setError('Insufficient balance. You can claim up to ' + formatNaira(availableCommissionNgn) + '.')
      return
    }
    if (withdrawalType === 'SPECIAL_ACCOUNT' && user.specialAccountUnlocked === false) {
      setError('Unlock the Special Account with your access code before requesting a withdrawal.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await api<{ request: WithdrawalRequest }>('/withdrawals', token, {
        method: 'POST',
        body: JSON.stringify({
          type: withdrawalType,
          amountNgn,
          catalogItemId: withdrawalType === 'ITEM' ? withdrawalItemId : null,
        }),
      })
      setWithdrawalRequests((current) => [result.request, ...current])
      setWithdrawalAmount('')
      setWithdrawalItemId('')
      setNotice('Your withdrawal claim has been sent to Admin for review.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Withdrawal request could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  function clearProductGateTimer() {
    if (productGateTimerRef.current !== null) {
      window.clearTimeout(productGateTimerRef.current)
      productGateTimerRef.current = null
    }
  }

  function openProductDetails(item: CatalogItem) {
    clearProductGateTimer()
    setSelectedSize('')
    setSelectedItem(item)
    setProductModalReady(false)
    productGateTimerRef.current = window.setTimeout(() => {
      productGateTimerRef.current = null
      setProductModalReady(true)
    }, 2000)
  }

  function closeProductDetails() {
    clearProductGateTimer()
    setProductModalReady(false)
    setError('')
    setSelectedItem(null)
    setSelectedSize('')
    setPlanRequestReceipt(null)
    setPlanSenderName('')
    setPlanPaymentReference('')
    setPlanDeliveryName(user.fullName)
    setPlanDeliveryPhone(customerProfile?.phoneNumber ?? '')
    setPlanDeliveryAddress(customerProfile?.residentialAddress ?? '')
    setFrequency('MONTHLY')
    setPeriods(12)
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!requireActivation()) return
    if (!selectedItem) return
    if (!planRequestReceipt) {
      setError('Upload a receipt for the first installment payment.')
      return
    }
    const planReceiptProblem = validateReceipt(planRequestReceipt)
    if (planReceiptProblem) {
      setError(planReceiptProblem)
      return
    }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('catalogItemId', selectedItem.id)
    form.set('frequency', frequency)
    form.set('totalPeriods', String(periods))
    form.set('senderName', planSenderName)
    form.set('paymentReference', planPaymentReference)
    form.set('deliveryName', planDeliveryName)
    form.set('deliveryPhone', planDeliveryPhone)
    form.set('deliveryAddress', planDeliveryAddress)
    form.set('receipt', planRequestReceipt)
    const submittedItemName = `${selectedItem.brand} ${selectedItem.model}`
    const submittedFrequency = frequency.toLowerCase()
    try {
      const result = await api<{ request: PlanRequest }>('/plan-requests', token, {
        method: 'POST',
        body: form,
      })
      setPlanRequests((current) => [result.request, ...current])
      closeProductDetails()
      setTab('Installments')
      setPlanRequestSuccess(`Your ${submittedFrequency} plan request for ${submittedItemName} and its first-payment receipt were submitted for Admin review.`)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your plan could not be created.')
    } finally {
      setBusy(false)
    }
  }

  async function submitRemittance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!remittancePlan || !remittanceReceipt) {
      setError('Choose a receipt image to submit this remittance.')
      return
    }
    const remittanceReceiptProblem = validateReceipt(remittanceReceipt)
    if (remittanceReceiptProblem) {
      setError(remittanceReceiptProblem)
      return
    }
    const amount = remittanceInfo?.unit ?? remittancePlan.amountPerPeriodNgn
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('amountNgn', String(amount))
    form.set('receipt', remittanceReceipt)
    if (remitTokenRequest) form.set('tokenRequested', 'true')
    try {
      const result = await api<{ remittance: InstallmentPlan['remittances'][number] }>(
        `/installments/${remittancePlan.id}/remittances`,
        token,
        { method: 'POST', body: form },
      )
      setPlans((current) =>
        current.map((plan) =>
          plan.id === remittancePlan.id
            ? { ...plan, remittances: [result.remittance, ...plan.remittances] }
            : plan,
        ),
      )
      setRemittancePlan(null)
      setRemittanceReceipt(null)
      setRemitTokenRequest(false)
      setNotice(
        remitTokenRequest
          ? 'Payment receipt and token request submitted. Tokens are issued once Admin confirms the payment.'
          : 'Remittance submitted and awaiting confirmation.'
      )
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your remittance could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  async function submitCommissionPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amountNgn = Number(payoutAmount)
    if (!Number.isSafeInteger(amountNgn) || amountNgn <= 0) {
      setError('Enter a valid payout amount.')
      return
    }
    if (amountNgn > availableCommissionNgn) {
      setError('Insufficient balance. You can request up to ' + formatNaira(availableCommissionNgn) + '.')
      return
    }
    setPayoutBusy(true)
    setError('')
    try {
      const result = await api<{ request: WithdrawalRequest }>('/agent/commission-payout', token, {
        method: 'POST',
        body: JSON.stringify({ amountNgn }),
      })
      setWithdrawalRequests((current) => [result.request, ...current])
      setPayoutAmount('')
      setNotice('Commission payout requested. Admin will review and release your payment.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Your payout request could not be submitted.')
    } finally {
      setPayoutBusy(false)
    }
  }

  async function refreshTokenWallet() {
    setBusy(true)
    setError('')
    try {
      const [profile, wallet, payments] = await Promise.all([
        api<{ user: User }>('/auth/me', token),
        api<{ transactions: TokenTransaction[] }>('/tokens/transactions', token),
        api<{ payments: TokenPayment[] }>('/tokens/purchases', token),
      ])
      updateUser(profile.user)
      setTransactions(wallet.transactions)
      setTokenPurchases(payments.payments)
      setNotice('Wallet and payment statuses are up to date.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Wallet status could not be refreshed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitTokenPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedTokenPlan || !tokenReceipt) {
      setError('Choose a receipt image to submit your token payment.')
      return
    }
    const tokenReceiptProblem = validateReceipt(tokenReceipt)
    if (tokenReceiptProblem) {
      setError(tokenReceiptProblem)
      return
    }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.set('planId', selectedTokenPlan.id)
    form.set('senderName', tokenSenderName)
    form.set('paymentReference', tokenReference)
    form.set('receipt', tokenReceipt)
    try {
      const result = await api<{ payment: TokenPayment }>('/tokens/purchase', token, {
        method: 'POST',
        body: form,
      })
      setTokenPurchases((current) => [result.payment, ...current])
      setSelectedTokenPlan(null)
      setTokenSenderName('')
      setTokenReference('')
      setTokenReceipt(null)
      setTab('Wallet')
      setNotice('Token payment submitted. Tokens will be added after Admin confirms the receipt.')
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Token payment could not be submitted.')
    } finally {
      setBusy(false)
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice('Copied to clipboard.')
    } catch {
      setError('Clipboard access is unavailable in this browser.')
    }
  }

  async function copyContact(value: string) {
    setCopiedContact('')
    setContactCopyError('')
    try {
      await navigator.clipboard.writeText(value)
      setCopiedContact(value)
    } catch {
      setContactCopyError('Clipboard access is unavailable in this browser.')
    }
  }

  function dismissNotices() {
    setError('')
    setNotice('')
  }

  function addToCart(item: CatalogItem, chosenSize?: string) {
    if (!requireCartActivation()) return
    if (isAgent) {
      setError('Agent and marketer accounts cannot purchase items.')
      return
    }
    if (!item.inStock) {
      setError(`${item.brand} ${item.model} is currently out of stock.`)
      return
    }
    const size = (chosenSize ?? selectedSize ?? '').trim() || item.inchesOrSize
    setCartEntries((current) => {
      const ownedEntries = cartOwnerId === user.id ? current : []
      const existing = ownedEntries.find((entry) => entry.item.id === item.id && entry.selectedSize === size)
      if (existing) {
        return ownedEntries.map((entry) =>
          entry.item.id === item.id && entry.selectedSize === size
            ? { ...entry, quantity: Math.min(99, entry.quantity + 1) }
            : entry,
        )
      }
      return [...ownedEntries, { id: `${item.id}:${size}`, item, selectedSize: size, quantity: 1 }]
    })
    setCartOwnerId(user.id)
    closeProductDetails()
    setNotice(`${item.brand} ${item.model} added to your cart.`)
  }

  function changeCartQuantity(entryId: string, delta: number) {
    setCartEntries((current) =>
      current
        .map((entry) => (entry.id === entryId ? { ...entry, quantity: Math.min(99, Math.max(0, entry.quantity + delta)) } : entry))
        .filter((entry) => entry.quantity > 0),
    )
  }

  function removeCartEntry(entryId: string) {
    setCartEntries((current) => current.filter((entry) => entry.id !== entryId))
  }

  function clearCart() {
    setCartEntries([])
  }

  async function checkoutCart(details: CartCheckoutDetails) {
    if (!requireCartActivation()) return
    if (isAgent) {
      setError('Agent and marketer accounts cannot checkout or buy items.')
      return
    }
    setBusy(true)
    setError('')
    const failures: string[] = []
    const remainingEntries: CartEntry[] = []
    for (const entry of userCartEntries) {
      let failedUnits = 0
      for (let unit = 0; unit < entry.quantity; unit++) {
        const form = new FormData()
        form.set('catalogItemId', entry.item.id)
        form.set('frequency', details.frequency)
        form.set('totalPeriods', String(details.periods))
        form.set('senderName', details.senderName)
        form.set('paymentReference', details.paymentReference)
        form.set('deliveryName', details.deliveryName)
        form.set('deliveryPhone', details.deliveryPhone)
        form.set('deliveryAddress', details.deliveryAddress)
        form.set('receipt', details.receipt)
        try {
          const result = await api<{ request: PlanRequest }>('/plan-requests', token, { method: 'POST', body: form })
          setPlanRequests((current) => [result.request, ...current])
        } catch (issue) {
          failedUnits += 1
          failures.push(`${entry.item.brand} ${entry.item.model}: ${issue instanceof Error ? issue.message : 'could not be submitted'}`)
        }
      }
      if (failedUnits > 0) remainingEntries.push({ ...entry, quantity: failedUnits })
    }
    setBusy(false)
    if (failures.length) {
      setCartEntries(remainingEntries)
      setError(`Some items could not be submitted — ${failures.join(' | ')}`)
      return
    }
    setCartEntries([])
    setCartOpen(false)
    setTab('Installments')
    setNotice('Your order and first-payment receipt were submitted for Admin review as installment plan requests.')
  }

  function playChime(frequencies: number[], duration = 0.7, volume = 0.09) {
    try {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtor) return
      const context = new AudioCtor()
      const start = context.currentTime
      const gain = context.createGain()
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      gain.connect(context.destination)
      const step = duration / (frequencies.length + 1)
      frequencies.forEach((frequency, index) => {
        const oscillator = context.createOscillator()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(frequency, start + index * step)
        oscillator.connect(gain)
        oscillator.start(start + index * step)
        oscillator.stop(start + duration)
      })
      window.setTimeout(() => void context.close(), (duration + 0.3) * 1000)
    } catch {
      /* a missed chime must never block the submission flow */
    }
  }

  function playSuccessChime() {
    playChime([523.25, 783.99])
  }

  function playCelebrationChime() {
    playChime([523.25, 659.25, 783.99, 1046.5], 1.1, 0.1)
  }

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
      {mobileMenu && (
        <button
          aria-label="Close navigation"
          className="overlay-backdrop fixed inset-0 z-30 bg-slate-950/30 lg:hidden"
          onClick={() => setMobileMenu(false)}
        />
      )}
      <aside
        id="customer-navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col overflow-x-hidden overflow-y-auto border-r border-slate-100 bg-white px-5 py-6 transition-transform duration-150 ease-out will-change-transform motion-reduce:transition-none lg:translate-x-0 ${
          mobileMenu ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <a href="/dashboard" className="mb-10 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0B2545] p-1.5">
            <img src="/gastine-supa-trade-logo.jpeg" alt="Gastine Supa Trade logo" className="h-full w-full object-contain" />
          </div>
          <span className="min-w-0 leading-tight">
            <span className="block text-sm font-extrabold tracking-[.19em] text-slate-900">FAIR-BUY</span>
            <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-wide text-slate-400">Gastine Supa Trade Limited</span>
          </span>
        </a>
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">
          Workspace
        </p>
        <nav className="space-y-1">
          {navItems.map(({ name, icon: Icon }) => (
            <Fragment key={name}>
              <button
                onClick={() => {
                  openTab(name)
                  setMobileMenu(false)
                  dismissNotices()
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                  tab === name
                    ? 'bg-[#F5EBCC] text-[#A67C00]'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <Icon size={18} strokeWidth={1.9} />
                {name}
                {name === 'Installments' && activePlans.length > 0 && (
                  <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10px] text-slate-500">
                    {activePlans.length}
                  </span>
                )}
              </button>
              {approved && name === 'Special Account' && (
                <div className="mb-2 min-w-0 space-y-2 px-1 pt-1">
                  <SummaryCard
                    icon={CreditCard}
                    label="Active plans"
                    value={String(activePlans.length).padStart(2, '0')}
                    footnote={activePlans.length ? 'Keep your progress moving' : 'Your next big thing starts here'}
                    tone="blue"
                    compact
                  />
                  <SummaryCard
                    icon={Wallet}
                    label={user.role === 'AGENT' ? 'Commission balance' : 'Total remitted'}
                    value={formatNaira(user.role === 'AGENT' ? (user.commissionBalanceNgn ?? 0) : plans.reduce((sum, plan) => sum + plan.amountRemittedNgn, 0))}
                    footnote={user.role === 'AGENT' ? `Your agent code: ${user.agentCode ?? '—'}` : 'Across all installment plans'}
                    tone="amber"
                    compact
                  />
                  {tab === 'Overview' && (
                    <>
                      <section className="min-w-0 rounded-2xl border border-slate-100 bg-white p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="text-xs font-semibold tracking-tight text-slate-900">Your active plans</h2>
                            <p className="mt-0.5 text-[10px] leading-4 text-slate-500">Every remittance brings you closer to owning it.</p>
                          </div>
                          <button
                            onClick={() => setTab('Installments')}
                            className="shrink-0 text-[10px] font-bold text-[#A67C00]"
                          >
                            See all
                          </button>
                        </div>
                        <div className="mt-3 min-w-0">
                          {dashboardPending && !installmentRows.length ? (
                            showSidebarSkeleton ? (
                              <OverlaySkeleton rows={2} compact />
                            ) : (
                              <div className="min-h-20" aria-hidden="true" />
                            )
                          ) : installmentRows.length ? (
                            <div className="min-w-0 space-y-2">
                              {visibleInstallments.map((plan) => (
                                <InstallmentCard
                                  key={plan.id}
                                  plan={plan}
                                  compact
                                  claimStatus={plan.status === 'COMPLETED' ? itemClaims.find((claim) => claim.planId === plan.id)?.status : undefined}
                                  onRemit={() => {
                                    if (requireActivation()) setRemittancePlan(plan)
                                  }}
                                  onOpen={() => setBreakdownPlan(plan)}
                                />
                              ))}
                            </div>
                          ) : (
                            <EmptyState
                              compact
                              icon={CreditCard}
                              title="Your next big thing starts here"
                              text={isAgent
                                ? 'Agent and marketer accounts cannot purchase items. Your dashboard focuses on referrals and earnings.'
                                : 'Choose an item from the catalog to set up a weekly or monthly payment plan.'
                              }
                              action={isAgent ? undefined : 'Explore the catalog'}
                              onAction={isAgent ? undefined : () => setTab('Shop')}
                            />
                          )}
                          {installmentRows.length > 0 && (
                            <PaginationControls
                              compact
                              page={visibleInstallmentPage}
                              pageCount={installmentPageCount}
                              onPageChange={setInstallmentPage}
                            />
                          )}
                        </div>
                      </section>
                      <section className="min-w-0 rounded-2xl border border-slate-100 bg-white p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="text-xs font-semibold tracking-tight text-slate-900">Recent token activity</h2>
                            <p className="mt-0.5 text-[10px] leading-4 text-slate-500">A clear view of your wallet top-ups.</p>
                          </div>
                          <button onClick={() => setTab('Wallet')} className="shrink-0 text-[10px] font-bold text-[#A67C00]">
                            Wallet details
                          </button>
                        </div>
                        <div className="mt-3 min-w-0">
                          {dashboardPending && !transactions.length ? (
                            showSidebarSkeleton ? (
                              <OverlaySkeleton rows={2} compact />
                            ) : (
                              <div className="min-h-20" aria-hidden="true" />
                            )
                          ) : transactions.length ? (
                            <div className="min-w-0 overflow-hidden rounded-xl border border-slate-100">
                              {visibleTransactions.map((transaction, index) => (
                                <div
                                  key={transaction.id}
                                  className={`flex min-w-0 items-start gap-2 px-2 py-2.5 ${
                                    index ? 'border-t border-slate-100' : ''
                                  }`}
                                >
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F5EBCC] text-[#A67C00]">
                                    <ArrowDownLeft size={14} />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-[11px] font-semibold text-slate-800">{transaction.planName} pack</p>
                                    <p className="mt-0.5 text-[10px] text-slate-400">{formatDate(transaction.createdAt)}</p>
                                  </div>
                                  <span className="shrink-0 text-right">
                                    <span className="block text-[11px] font-bold text-slate-800">
                                      +{transaction.tokensPurchased} tokens
                                    </span>
                                    <span className="text-[10px] text-slate-400">{formatNaira(transaction.amountNgn)}</span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <EmptyState
                              compact
                              icon={Wallet}
                              title="Your wallet is ready"
                              text="Your token balance and approved wallet activity will appear here."
                            />
                          )}
                          {transactions.length > 0 && (
                            <PaginationControls
                              compact
                              page={visibleActivityPage}
                              pageCount={activityPageCount}
                              onPageChange={setActivityPage}
                            />
                          )}
                        </div>
                      </section>
                    </>
                  )}
                </div>
              )}
            </Fragment>
          ))}
        </nav>

        <div className="mt-auto w-full min-w-0 shrink-0 rounded-2xl bg-[#F5EBCC] p-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-[#A67C00] shadow-sm">
            <CircleHelp size={18} />
          </span>
          <p className="mt-4 text-sm font-semibold">Need a hand?</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Our team is here to help you get started.
          </p>
          <button
            type="button"
            onClick={() => setCustomerServiceOpen(true)}
            className="mt-3 inline-flex min-w-0 flex-wrap items-center gap-1 text-xs font-bold text-[#A67C00]"
          >
            Contact support <ArrowRight size={13} />
          </button>
        </div>
        <button
          onClick={onLogout}
          className="mt-5 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-800"
        >
          <LogOut size={18} /> Sign out
        </button>
      </aside>

      <main className="min-h-screen min-w-0 lg:pl-[260px]">
        <header className="sticky top-3 z-20 mx-1.5 flex h-[60px] min-w-0 items-center justify-between rounded-full border border-slate-200/80 bg-white/85 px-2.5 shadow-sm backdrop-blur-md sm:mx-6 sm:px-6 lg:mx-6 lg:px-4">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open dashboard menu"
              aria-controls="customer-navigation"
              aria-expanded={mobileMenu}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-700 transition hover:bg-slate-50 lg:hidden"
            >
              <Menu size={18} />
            </button>
            {tab !== 'Overview' && (
              <button
                type="button"
                onClick={() => setTab('Overview')}
                className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 sm:inline-flex"
              >
                <ArrowLeft size={15} /> <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <div className="min-w-0">
              <p className="max-w-[72px] truncate text-sm font-bold text-slate-900 sm:max-w-none">{tab}</p>
              <p className="mt-0.5 hidden text-[11px] text-slate-400 sm:block">
                Good things, within reach.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <InstallAppButton />
            <div className="flex items-center gap-1.5 sm:gap-2">
              {!isAgent && (
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  aria-label={cartCount ? `Cart, ${cartCount} item${cartCount === 1 ? '' : 's'}` : 'Cart'}
                  className={`relative grid h-8 w-8 place-items-center rounded-xl border transition sm:h-10 sm:w-10 ${
                    cartCount
                      ? 'border-[#C9A227] bg-[#F5EBCC] text-[#8a6d00]'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <ShoppingCart size={17} />
                  {cartCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#0B2545] px-1 text-[10px] font-bold text-white">
                      {cartCount > 9 ? '9+' : cartCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setCustomerServiceOpen(true)}
                aria-label="Customer Service"
                title="Customer Service"
                className="inline-flex h-8 w-8 items-center justify-center gap-2 rounded-full bg-[#0B2545] text-xs font-bold text-white transition hover:bg-[#0B2545] xl:h-auto xl:w-auto xl:px-4 xl:py-2.5"
              >
                <Headset size={15} />
                <span className="hidden xl:inline">Customer Service</span>
              </button>
            </div>
            <div className="hidden rounded-full bg-[#F5EBCC] px-3 py-2 text-xs font-bold text-[#A67C00] sm:flex sm:items-center sm:gap-2">
              <Sparkles size={14} /> {user.tokenBalance} tokens
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const opening = !notifOpen
                  if (opening) {
                    const signedInAt = activeSignInTimestamp || loginTimestamp || new Date().toISOString()
                    setActiveSignInTimestamp(signedInAt)
                    setNotifications((current) => current.map((item) => (
                      item.title.trim().toLowerCase() === 'welcome' ||
                      item.body.trim().toLowerCase() === 'you are welcome to fair-buy'
                        ? { ...item, createdAt: signedInAt, updatedAt: signedInAt }
                        : item
                    )))
                  }
                  setNotifOpen(opening)
                }}
                aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                className={`relative grid h-8 w-8 place-items-center rounded-xl border transition sm:h-10 sm:w-10 ${
                  notifOpen
                    ? 'border-[#C9A227] bg-[#F5EBCC] text-[#8a6d00]'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#0B2545] px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="overlay-backdrop fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
              )}
              {notifOpen && (
                <div className="overlay-popover fixed inset-x-3 top-20 z-50 mx-auto max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mx-0 sm:mt-2 sm:w-96 sm:max-w-none">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <p className="text-sm font-bold text-[#0B2545]">Notifications</p>
                    <span className="rounded-full bg-[#F5EBCC] px-2 py-0.5 text-[10px] font-bold text-[#A67C00]">
                      {notifications.length} message{notifications.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notificationsPending && !notifications.length ? (
                      showNotificationSkeleton ? (
                        <OverlaySkeleton rows={3} compact />
                      ) : (
                        <div className="min-h-32" aria-hidden="true" />
                      )
                    ) : notifications.length ? (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className={`border-b border-slate-100 px-4 py-3 last:border-0 ${item.readAt ? '' : 'bg-[#F5EBCC]/40'}`}
                        >
                          <div className="flex items-start gap-2">
                            {!item.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#C9A227]" />}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0B2545]">{item.title}</p>
                              <p className="mt-1 text-xs leading-5 text-slate-600">{item.body}</p>
                              <p className="mt-1.5 text-[10px] text-slate-400">{formatDateTime(item.createdAt)}</p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="px-4 py-8 text-center text-xs text-slate-500">
                        No messages from Admin yet.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 border-l border-slate-100 pl-2 sm:gap-2.5 sm:pl-4">
              <AvatarBadge
                avatarUrl={user.avatarUrl}
                fullName={user.fullName}
                onPreview={() => setProfilePreviewUrl(user.avatarUrl ?? null)}
              />
              <div className="hidden min-w-0 xl:block">
                <p className="max-w-36 truncate text-xs font-bold text-slate-800">
                  {user.fullName}
                </p>
                <p className="text-[10px] text-slate-400">
                  {user.role === 'CUSTOMER' ? 'Customer account' : 'Member account'}
                </p>
              </div>
              <ChevronDown size={14} className="hidden text-slate-400 xl:block" />
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-5 py-7 pb-[calc(7rem_+_env(safe-area-inset-bottom))] sm:px-8 sm:py-9 sm:pb-[calc(7rem_+_env(safe-area-inset-bottom))] lg:px-10 lg:pb-9">
          {(error || notice) && (
            <div
              role={error ? 'alert' : 'status'}
              className={`mb-6 flex items-start justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
                error
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-[#E5D9A8] bg-[#F5EBCC] text-[#8a6d00]'
              }`}
            >
              <span>{error || notice}</span>
              <button onClick={dismissNotices} aria-label="Dismiss" className="shrink-0 opacity-60 hover:opacity-100">
                <X size={17} />
              </button>
            </div>
          )}

          {tab === 'Overview' && marqueeConfig?.enabled && (
            <ChristmasGreetingBanner message={marqueeConfig.message} />
          )}

          {tab === 'Overview' ? (
            <section className="relative mb-5 overflow-hidden rounded-[1.4rem] border border-[#C9A227]/50 bg-[#0B2545] px-4 py-4 shadow-[0_24px_70px_-48px_rgba(11,37,69,.8)] sm:px-7 sm:py-6">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(201,162,39,.24),transparent_70%)]" />
                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.035)_1px,transparent_1px)] bg-[size:36px_36px]" />
              </div>
              <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="shrink-0 rounded-full border-2 border-[#E5C55A] p-[3px] shadow-[0_0_0_3px_rgba(201,162,39,.14)]">
                    <AvatarBadge
                      avatarUrl={user.avatarUrl}
                      fullName={user.fullName}
                      onPreview={() => setProfilePreviewUrl(user.avatarUrl ?? null)}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#E5C55A]">
                      {new Intl.DateTimeFormat('en-NG', { weekday: 'long', month: 'long', day: 'numeric' }).format(now)}
                    </p>
                    <h1 className="mt-1 truncate text-[22px] font-bold tracking-[-.035em] text-white sm:text-3xl">
                      Welcome, <span className="text-[#E5C55A]">{user.fullName}</span>
                    </h1>
                    <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#C8D4E6]">
                      Your trusted installment shopping dashboard — plan with confidence, track every payment, and move closer to your goals.
                    </p>
                  </div>
                </div>
                <div className="shrink-0 rounded-xl border border-[#E5C55A]/35 bg-white/[.07] p-3 backdrop-blur-sm">
                  <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#E5C55A]">Customer Account Code</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="rounded-full bg-[#C9A227] px-2.5 py-1.5 text-xs font-black tracking-[.1em] text-[#0B2545]">
                      {user.acCode ?? 'Pending'}
                    </span>
                    {user.acCode && (
                      <button
                        type="button"
                        onClick={() => void copy(user.acCode ?? '')}
                        aria-label="Copy account code"
                        className="grid h-8 w-8 place-items-center rounded-full border border-white/15 text-[#E5C55A] transition hover:bg-white/10"
                      >
                        <Copy size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[.17em] text-[#A67C00]">
                  {new Intl.DateTimeFormat('en-NG', { weekday: 'long', month: 'long', day: 'numeric' }).format(now)}
                </p>
                <h1 className="text-[28px] font-semibold tracking-[-.04em] text-slate-950 sm:text-3xl">
                  {tab === 'Shop'
                    ? 'Find your next essential'
                    : tab === 'Wallet'
                      ? 'Your token wallet'
                      : tab === 'Installments'
                        ? 'Your installment plans'
                        : tab === 'Special Account'
                          ? 'Your Special Account'
                          : tab === 'Earnings'
                            ? 'Your agent earnings'
                            : 'Your profile'}
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  {tab === 'Profile'
                    ? 'Your registered information is available here in read-only form.'
                    : 'Your Fair Buy account, all in one place.'}
                </p>
              </div>
            </div>
          )}

          {approved && (
            <>

              {(tab === 'Overview' || tab === 'Wallet') && tokenRequests.length > 0 && (
                <section className="mb-7 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                        <Sparkles size={17} className="text-[#C9A227]" /> Token Requests
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Tokens tied to your installment payments. Copy issued tokens with one tap.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#F5EBCC] px-2.5 py-1 text-[10px] font-bold text-[#A67C00]">
                        {tokenRequests.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTokenRequestsOpen((open) => !open)}
                        aria-label={tokenRequestsOpen ? 'Collapse token requests' : 'Expand token requests'}
                        aria-expanded={tokenRequestsOpen}
                        className="grid h-8 w-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                      >
                        <ChevronDown size={15} className={`transition-transform duration-300 ${tokenRequestsOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>
                  <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${tokenRequestsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                    <div className="overflow-hidden">
                      <div className="mt-4 space-y-2.5">
                    {tokenRequests.map(({ remittance, plan }) => (
                      <div
                        key={remittance.id}
                        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 px-4 py-3 text-xs sm:flex-nowrap"
                      >
                        <span
                          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                            remittance.status === 'CONFIRMED' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-amber-50 text-amber-600'
                          }`}
                        >
                          {remittance.status === 'CONFIRMED' ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold text-slate-800">
                            {plan.item ? `${plan.item.brand} ${plan.item.model}` : 'your installment plan'}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-slate-400">
                            Plan {plan.id.slice(0, 8).toUpperCase()} · {formatNaira(remittance.amountNgn)} ·{' '}
                            {Math.round(remittance.amountNgn / plan.amountPerPeriodNgn)} installment
                            {Math.round(remittance.amountNgn / plan.amountPerPeriodNgn) === 1 ? '' : 's'} covered · {formatDate(remittance.createdAt)}
                          </span>
                        </span>
                        {remittance.status === 'PENDING' && (
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700">
                            Token requested — awaiting Admin
                          </span>
                        )}
                        {remittance.status === 'CONFIRMED' && remittance.issuedToken == null && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">
                            Confirmed
                          </span>
                        )}
                        {remittance.status === 'CONFIRMED' && remittance.issuedToken != null && (
                          <button
                            type="button"
                            onClick={() => copy(String(remittance.issuedToken))}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0B2545] px-3 py-1.5 text-[10px] font-bold text-white transition hover:bg-[#12335c]"
                          >
                            <Copy size={12} /> Copy token · {remittance.issuedToken}
                          </button>
                        )}
                      </div>
                    ))}
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {(tab === 'Overview' || tab === 'Shop') && (
                <section className="mb-8">
                  {tab === 'Shop' && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault()
                        setSubmittedSearch(shopSearch.trim())
                      }}
                      className="sticky top-2 z-10 mb-4 flex items-center gap-2 rounded-full border border-neutral-200/70 bg-white/95 py-2 pl-2 pr-2 shadow-sm backdrop-blur"
                    >
                      <button
                        type="button"
                        onClick={() => setTab('Overview')}
                        aria-label="Back to overview"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-neutral-800 transition hover:bg-neutral-100"
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-neutral-800 px-3.5 py-2">
                        <Flame size={14} className="shrink-0 text-[#C9A227]" />
                        <input
                          type="search"
                          value={shopSearch}
                          onChange={(event) => setShopSearch(event.target.value)}
                          placeholder="Search products, brands, specs"
                          aria-label="Search products"
                          className="min-w-0 flex-1 bg-transparent text-xs text-neutral-800 outline-none placeholder:text-neutral-400"
                        />
                      </div>
                      <button
                        type="submit"
                        aria-label="Search"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-neutral-900 text-white transition hover:bg-neutral-700"
                      >
                        <Search size={15} />
                      </button>
                    </form>
                  )}
                  {tab === 'Overview' && (
                    <>
                    {showcaseItems.length > 0 && (
                      <section className="mb-5 rounded-2xl border border-[#C9A227]/50 bg-[#0B2545] p-3 sm:p-4">
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <h2 className="text-xs font-bold uppercase tracking-[.12em] text-[#F5D061]">Available products</h2>
                          <p className="text-[10px] text-[#C8D4E6]">Swipe or tap an item to explore</p>
                        </div>
                        <div className="product-showcase-viewport overflow-x-auto rounded-xl">
                          <div
                            className="product-showcase-track flex w-max items-stretch"
                            style={{ '--showcase-shift': `-${100 / showcaseCopies}%` } as CSSProperties}
                          >
                            {Array.from({ length: showcaseCopies }, (_, copyIndex) => (
                              <div
                                key={`showcase-copy-${copyIndex}`}
                                aria-hidden={copyIndex > 0}
                                className="flex shrink-0 gap-3 pr-3"
                              >
                                {showcaseItems.map((item) => (
                                  <button
                                    key={`${copyIndex}-${item.id}`}
                                    type="button"
                                    tabIndex={copyIndex === 0 ? undefined : -1}
                                    onClick={() => {
                                      if (!requireActivation()) return
                                      openProductDetails(item)
                                    }}
                                    aria-label={`View details for ${item.brand} ${item.model}`}
                                    className="w-36 shrink-0 overflow-hidden rounded-xl border border-[#E5C55A]/35 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#E5C55A] hover:shadow-md"
                                  >
                                    <div className="h-20 overflow-hidden bg-slate-100">
                                      {item.imageUrl ? (
                                        <HoldPreview className="h-full w-full">
                                          <CatalogImage
                                            path={item.imageUrl}
                                            token={token}
                                            alt={`${item.brand} ${item.model}`}
                                            className="h-full w-full object-cover"
                                          />
                                        </HoldPreview>
                                      ) : (
                                        <span className="grid h-full w-full place-items-center text-slate-400">
                                          <Package size={22} strokeWidth={1.5} />
                                        </span>
                                      )}
                                    </div>
                                    <div className="p-2">
                                      <p className="truncate text-[11px] font-semibold text-[#0B2545]">{item.brand} {item.model}</p>
                                      <span className="mt-1 inline-flex max-w-full truncate rounded-full bg-[#F5EBCC] px-2 py-0.5 text-[10px] font-bold text-[#8a6d00]">
                                        {formatNaira(item.priceNgn)}
                                      </span>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      </section>
                    )}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Popular categories</h2>
                        <p className="mt-1 text-xs text-slate-500">Find what you need and choose your payment pace.</p>
                      </div>
                      <button
                        onClick={() => setTab('Shop')}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#A67C00] hover:text-[#A67C00]"
                      >
                        View all <ArrowRight size={14} />
                      </button>
                    </div>
                    </>
                  )}
                  <div className="mb-4 grid min-w-0 grid-cols-2 gap-2.5 md:grid-cols-[minmax(220px,0.9fr)_minmax(0,1.1fr)] md:items-start">
                    <div className="relative min-w-0" ref={categoryDropdownRef}>
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={categoryDropdownOpen}
                        aria-controls="category-filter-options"
                        onClick={() => setCategoryDropdownOpen((open) => !open)}
                        className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#C9A227]/70 bg-[#0B2545] px-3 py-2.5 text-left text-[#E3C05C] shadow-sm transition hover:border-[#E3C05C]"
                      >
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#E3C05C]">Category</span>
                          <span className="block truncate text-sm font-semibold text-[#E3C05C]">{category || 'All Categories'}</span>
                        </span>
                        <ChevronDown size={16} className={`shrink-0 text-[#E3C05C] transition-transform ${categoryDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {categoryDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-2 rounded-xl border border-neutral-200 bg-white p-2 shadow-xl">
                          <div className="mb-2 flex min-w-0 items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2">
                            <Search size={14} className="shrink-0 text-neutral-400" />
                            <input
                              type="text"
                              value={categorySearch}
                              onChange={(event) => setCategorySearch(event.target.value)}
                              placeholder="Search categories or products"
                              aria-label="Search categories and products"
                              className="min-w-0 flex-1 bg-transparent text-xs text-neutral-800 outline-none placeholder:text-neutral-400"
                            />
                            {categorySearch && (
                              <button type="button" onClick={() => setCategorySearch('')} aria-label="Clear category search" className="shrink-0 text-neutral-400 hover:text-neutral-700">
                                <X size={14} />
                              </button>
                            )}
                          </div>
                          <div id="category-filter-options" role="listbox" aria-label="Categories" className="max-h-64 overflow-y-auto">
                            <button
                              type="button"
                              role="option"
                              aria-selected={!category}
                              onClick={() => selectCategory('')}
                              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition ${!category ? 'bg-neutral-900 font-semibold text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}
                            >
                              All Categories
                            </button>
                            {filteredCategoryCounts.map(({ name, count }) => (
                              <button
                                key={name}
                                type="button"
                                role="option"
                                aria-selected={category === name}
                                onClick={() => selectCategory(name)}
                                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-xs transition ${category === name ? 'bg-neutral-900 font-semibold text-white' : 'text-neutral-700 hover:bg-neutral-100'}`}
                              >
                                <span className="truncate">{name}</span>
                                <span className={`shrink-0 text-[10px] ${category === name ? 'text-white/70' : 'text-neutral-400'}`}>{count}</span>
                              </button>
                            ))}
                            {filteredCategoryCounts.length === 0 && (
                              <p className="px-3 py-4 text-center text-xs text-neutral-400">No matching categories.</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <label className="relative block min-w-0">
                      <span className="sr-only">Filter by brand</span>
                      <select
                        value={brand}
                        onChange={(event) => setBrand(event.target.value)}
                        aria-label="Filter by brand"
                        className="h-full min-h-[44px] w-full min-w-0 appearance-none truncate rounded-xl border border-[#C9A227]/70 bg-[#0B2545] px-3 pr-8 text-xs font-semibold text-[#E3C05C] shadow-sm outline-none transition focus:border-[#E3C05C] sm:text-sm"
                      >
                        <option value="" className="bg-white text-slate-900">All brands</option>
                        {brands.map((name) => <option key={name} value={name} className="bg-white text-slate-900">{name}</option>)}
                      </select>
                      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#E3C05C]" />
                    </label>
                    <div role="group" aria-label="Popular category filters" className="col-span-2 flex min-w-0 items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      <button
                        type="button"
                        onClick={() => selectCategory('')}
                        className={`shrink-0 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold transition ${!category ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'}`}
                      >
                        All
                      </button>
                      {popularCategories.map(({ name }) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => selectCategory(name)}
                          className={`shrink-0 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold transition ${category === name ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'}`}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div ref={productGridRef} className="scroll-mt-24">
                    <div className="grid grid-cols-2 gap-2 px-1.5 sm:grid-cols-3 xl:grid-cols-4">
                    {paginatedProductItems.map((item) => (
                      <MarketCard
                        key={item.id}
                        item={item}
                        token={token}
                        onSelect={() => {
                          if (!requireActivation()) return
                          openProductDetails(item)
                        }}
                        onAddToCart={(cartItem) => {
                          if (!requireCartActivation()) return
                          if (cartItem.sizeOptions.length > 0) {
                            openProductDetails(cartItem)
                            return
                          }
                          addToCart(cartItem)
                        }}
                      />
                    ))}
                    </div>
                  </div>
                  {tab === 'Overview' && categorySearch.trim() && productItems.length === 0 && (
                    <p className="px-3 py-8 text-center text-sm text-neutral-500">No products match your search.</p>
                  )}
                  {tab === 'Shop' && !marketItems.length && (
                    <div className="mx-2.5 rounded-2xl border border-slate-100 bg-white px-6 py-12 text-center">
                      <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#F5EBCC]">
                        <Search size={20} className="text-[#A67C00]" />
                      </span>
                      <p className="text-sm font-bold text-[#0B2545]">
                        {shopSearch.trim() ? `Product not found: “${shopSearch.trim()}”` : 'Product not found'}
                      </p>
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        {submittedSearch || shopSearch.trim()
                          ? 'This product is not available right now. It may be out of stock — check back soon or browse the categories above.'
                          : 'No products are available right now. Please check back soon.'}
                      </p>
                      {(submittedSearch || shopSearch.trim()) && (
                        <button
                          type="button"
                          onClick={() => {
                            setShopSearch('')
                            setSubmittedSearch('')
                          }}
                          className="primary-button mt-5 rounded-full px-5 py-2.5 text-xs font-bold"
                        >
                          Clear search
                        </button>
                      )}
                    </div>
                  )}
                  {productItems.length > productPageSize && (
                    <div className="mt-5 flex items-center justify-between gap-3 px-2.5">
                      <button
                        type="button"
                        disabled={currentProductPage <= 1}
                        onClick={() => changeProductPage(currentProductPage - 1)}
                        className="rounded-full border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <span aria-live="polite" className="text-xs font-medium text-neutral-500">Page {currentProductPage} of {productPageCount}</span>
                      <button
                        type="button"
                        disabled={currentProductPage >= productPageCount}
                        onClick={() => changeProductPage(currentProductPage + 1)}
                        className="rounded-full border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </section>
          )}

          {approved && (
            <>
              {tab === 'Installments' && (
                <section className="mb-8">
                  {tab === 'Installments' && planRequests.length > 0 && (
                    <div className="mb-6 rounded-2xl border border-slate-100 bg-white p-5">
                      <h2 className="text-sm font-semibold text-slate-900">Plan requests</h2>
                      <div className="mt-3 divide-y divide-slate-100">
                        {planRequests.map((request) => (
                          <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div>
                              <p className="text-xs font-bold text-slate-800">{request.item.brand} {request.item.model}</p>
                              <p className="mt-1 text-[11px] text-slate-400">{request.frequency.toLowerCase()} · first payment {formatNaira(request.amountPerPeriodNgn)}</p>
                            </div>
                            <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${request.status === 'APPROVED' ? 'bg-[#F5EBCC] text-[#A67C00]' : request.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{request.status}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mb-4 flex items-end justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                        All installment plans
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Every remittance brings you closer to owning it.
                      </p>
                    </div>
                  </div>
                  {installmentRows.length ? (
                    <div className="grid gap-4 xl:grid-cols-2">
                      {visibleInstallments.map((plan) => (
                        <InstallmentCard
                          key={plan.id}
                          plan={plan}
                          claimStatus={plan.status === 'COMPLETED' ? itemClaims.find((claim) => claim.planId === plan.id)?.status : undefined}
                          onRemit={() => {
                            if (requireActivation()) setRemittancePlan(plan)
                          }}
                          onOpen={() => setBreakdownPlan(plan)}
                        />
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={CreditCard}
                      title="Your next big thing starts here"
                      text={isAgent
                        ? 'Agent and marketer accounts cannot purchase items. Your dashboard focuses on referrals and earnings.'
                        : 'Choose an item from the catalog to set up a weekly or monthly payment plan.'
                      }
                      action={isAgent ? undefined : 'Explore the catalog'}
                      onAction={isAgent ? undefined : () => setTab('Shop')}
                    />
                  )}
                  {installmentRows.length > 0 && (
                    <PaginationControls
                      page={visibleInstallmentPage}
                      pageCount={installmentPageCount}
                      onPageChange={setInstallmentPage}
                    />
                  )}
                  {tab === 'Installments' && (
                    <RemittanceHistory plans={plans} />
                  )}
                </section>
              )}

              {tab === 'Wallet' && (
                <section className="mb-8">
                  <div className="mb-4 flex items-end justify-between">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                        Recent token activity
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">A clear view of your wallet top-ups.</p>
                    </div>
                    {tab === 'Wallet' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void refreshTokenWallet()}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {busy ? 'Refreshing…' : 'Refresh status'}
                      </button>
                    )}
                  </div>
                  {transactions.length ? (
                    <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
                      {visibleTransactions.map((transaction, index) => (
                        <div
                          key={transaction.id}
                          className={`flex items-center gap-3 px-4 py-4 sm:px-5 ${
                            index ? 'border-t border-slate-100' : ''
                          }`}
                        >
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
                            <ArrowDownLeft size={17} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">{transaction.planName} pack</p>
                            <p className="mt-1 text-xs text-slate-400">{formatDate(transaction.createdAt)}</p>
                          </div>
                          <span className="text-right">
                            <span className="block text-sm font-bold text-slate-800">
                              +{transaction.tokensPurchased} tokens
                            </span>
                            <span className="text-xs text-slate-400">{formatNaira(transaction.amountNgn)}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={Wallet}
                      title="Your wallet is ready"
                      text="Your token balance and approved wallet activity will appear here."
                    />
                  )}
                  {transactions.length > 0 && (
                    <PaginationControls
                      page={visibleActivityPage}
                      pageCount={activityPageCount}
                      onPageChange={setActivityPage}
                    />
                  )}
                </section>
              )}

              {tab === 'Wallet' && (
                <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                  <div className="mb-4">
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900">Token payment requests</h2>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Tokens are credited only after an administrator confirms your payment receipt.
                    </p>
                  </div>
                  {tokenPurchases.length ? (
                    <div className="divide-y divide-slate-100">
                      {tokenPurchases.map((payment) => (
                        <div key={payment.id} className="flex flex-wrap items-center gap-3 py-4 first:pt-0 last:pb-0">
                          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                            payment.status === 'APPROVED'
                              ? 'bg-[#F5EBCC] text-[#A67C00]'
                              : payment.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-600'
                                : 'bg-amber-50 text-amber-600'
                          }`}>
                            {payment.status === 'APPROVED' ? <CheckCircle2 size={17} /> : <Clock3 size={17} />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-800">{payment.planName} pack · {payment.tokensPurchased} tokens</p>
                            <p className="mt-1 text-xs text-slate-400">{formatNaira(payment.amountNgn)} · submitted {formatDate(payment.createdAt)}</p>
                          </div>
                          <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${
                            payment.status === 'APPROVED'
                              ? 'bg-[#F5EBCC] text-[#A67C00]'
                              : payment.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}>
                            {payment.status === 'APPROVED' ? 'Confirmed · tokens credited' : payment.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">You have no token payment requests yet.</p>
                  )}
                </section>
              )}

              {tab === 'Wallet' && (
              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                <h2 className="text-base font-semibold text-slate-900">Withdrawal / Claim</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">{isAgent
                  ? 'Agent and marketer accounts withdraw their earned commission as cash. Admin reviews every request before payment.'
                  : 'Submit an item or cash claim for Admin review. Your registered bank details are shared with the review team.'}</p>
                <form onSubmit={submitWithdrawal} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
                  <label className="block text-xs font-semibold text-slate-700">
                    Withdrawal type
                    <select value={withdrawalType} onChange={(event) => {
                      const nextType = event.target.value as 'ITEM' | 'CASH' | 'SPECIAL_ACCOUNT'
                      setWithdrawalType(nextType)
                      if (nextType === 'CASH') setWithdrawalItemId('')
                    }} className="form-control mt-2">
                      {isAgent ? <option value="CASH">Cash Withdrawal (Commission)</option> : <option value="ITEM">Item Withdrawal</option>}
                      {!isAgent && <option value="CASH">Cash Withdrawal</option>}
                      {!isAgent && <option value="SPECIAL_ACCOUNT">Special Account Withdrawal</option>}
                    </select>
                  </label>
                  {withdrawalType === 'ITEM' && (
                    <label className="block text-xs font-semibold text-slate-700">
                      Available item
                      <select required value={withdrawalItemId} onChange={(event) => setWithdrawalItemId(event.target.value)} className="form-control mt-2">
                        <option value="">Choose an available item</option>
                        {availableWithdrawalItems.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.brand} {item.model} · {item.inchesOrSize} · {formatNaira(item.priceNgn)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="block text-xs font-semibold text-slate-700">
                    Amount (₦)
                    <input type="number" min="1" step="1" required value={withdrawalAmount} onChange={(event) => setWithdrawalAmount(event.target.value)} className="form-control mt-2" placeholder="Enter amount" />
                  </label>
                  <button
                    disabled={
                      busy ||
                      !approved ||
                      (withdrawalType === 'ITEM' && !withdrawalItemId) ||
                      (withdrawalType === 'CASH' && (!Number(withdrawalAmount) || Number(withdrawalAmount) > availableCommissionNgn || availableCommissionNgn <= 0))
                    }
                    className="primary-button"
                  >
                    <Banknote size={15} /> {withdrawalType === 'CASH' && availableCommissionNgn <= 0 ? 'Insufficient balance' : 'Claim'}
                  </button>
                </form>
                {isAgent && availableCommissionNgn <= 0 && (
                  <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                    Insufficient balance. Your commission balance is {formatNaira(user.commissionBalanceNgn ?? 0)}
                    {pendingPayoutNgn > 0 ? ` with ${formatNaira(pendingPayoutNgn)} awaiting Admin review.` : '.'}
                  </p>
                )}
                {withdrawalRequests.length > 0 && (
                  <div className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
                    {withdrawalRequests.map((request) => (
                      <button
                        type="button"
                        key={request.id}
                        onClick={() => setSelectedWithdrawal(request)}
                        className="flex w-full items-center justify-between gap-3 py-3 text-left text-xs transition hover:bg-slate-50"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <ChevronRight size={13} className="shrink-0 text-slate-400" />
                          <span className="truncate font-semibold text-slate-700">{request.type === 'ITEM' && request.item ? `${request.item.brand} ${request.item.model} · ` : ''}{formatNaira(request.amountNgn)}</span>
                        </span>
                        <span className={request.status === 'RELEASED' ? 'font-bold text-[#A67C00]' : request.status === 'REJECTED' ? 'font-bold text-rose-600' : 'font-bold text-amber-600'}>{request.status}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
              )}

              {tab === 'Earnings' && user.role === 'AGENT' && (
                <>
                  <section className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5D9A8] bg-[#0B2545] p-5 text-white sm:p-6">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#E3C05C]">Your referral code</p>
                      <p className="mt-1 text-3xl font-black tracking-[.22em]">{user.agentCode ?? '—'}</p>
                      <p className="mt-1 text-xs text-[#c8d4e6]">Earned balance: {formatNaira(user.commissionBalanceNgn ?? 0)}</p>
                    </div>
                    {user.agentCode && (
                      <button
                        type="button"
                        onClick={() => void copy(user.agentCode ?? '')}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#E3C05C] px-5 py-3 text-sm font-bold text-[#0B2545] transition hover:bg-[#F5EBCC]"
                      >
                        <Copy size={15} /> Copy code
                      </button>
                    )}
                  </section>
                  <section className="mb-7 grid gap-4 sm:grid-cols-3">
                    <SummaryCard
                      icon={UserRound}
                      label="Registered customers"
                      value={String(referredCustomers.length)}
                      footnote="People who signed up with your code"
                      tone="green"
                    />
                    <SummaryCard
                      icon={Banknote}
                      label="Total earnings"
                      value={formatNaira(totalEarnedNgn)}
                      footnote="2% of principal paid; markup excluded"
                      tone="blue"
                    />
                    <SummaryCard
                      icon={Wallet}
                      label="Commission balance"
                      value={formatNaira(user.commissionBalanceNgn ?? 0)}
                      footnote={`Your agent code: ${user.agentCode ?? '—'}`}
                      tone="amber"
                    />
                  </section>
                  <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                    <div className="mb-4">
                      <h2 className="text-lg font-semibold tracking-tight text-slate-900">Commission payout</h2>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Request your earned 2% commission. Admin reviews and releases the payment to your registered bank account.
                      </p>
                    </div>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5EBCC] px-4 py-3">
                      <span className="text-sm font-medium text-slate-600">Available for payout</span>
                      <span className="text-base font-bold text-[#A67C00]">
                        {formatNaira(availableCommissionNgn)}
                        {pendingPayoutNgn > 0 && (
                          <span className="ml-2 text-[10px] font-semibold text-amber-700">
                            ({formatNaira(pendingPayoutNgn)} awaiting Admin)
                          </span>
                        )}
                      </span>
                    </div>
                    {payoutRequests.length > 0 && (
                      <div className="mb-4">
                        <div className="grid gap-3 sm:grid-cols-3">
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Status
                            <select
                              value={payoutStatusFilter}
                              onChange={(event) => setPayoutStatusFilter(event.target.value as 'ALL' | 'PENDING' | 'RELEASED' | 'REJECTED')}
                              className="form-control mt-1.5"
                            >
                              <option value="ALL">All statuses</option>
                              <option value="PENDING">Under review</option>
                              <option value="RELEASED">Paid</option>
                              <option value="REJECTED">Rejected</option>
                            </select>
                          </label>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            From
                            <input
                              type="date"
                              value={payoutFromDate}
                              max={payoutToDate || undefined}
                              onChange={(event) => setPayoutFromDate(event.target.value)}
                              className="form-control mt-1.5"
                            />
                          </label>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            To
                            <input
                              type="date"
                              value={payoutToDate}
                              min={payoutFromDate || undefined}
                              onChange={(event) => setPayoutToDate(event.target.value)}
                              className="form-control mt-1.5"
                            />
                          </label>
                        </div>
                        {payoutFiltersActive && (
                          <button
                            type="button"
                            onClick={() => { setPayoutStatusFilter('ALL'); setPayoutFromDate(''); setPayoutToDate('') }}
                            className="mt-2 text-[10px] font-bold text-[#A67C00] underline"
                          >
                            Clear filters
                          </button>
                        )}
                        {filteredPayoutRequests.length > 0 ? (
                          <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
                            {filteredPayoutRequests.map((request) => (
                              <div key={request.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                                <span className="font-semibold text-slate-700">{formatDate(request.createdAt)}</span>
                                <span className="font-bold text-slate-800">{formatNaira(request.amountNgn)}</span>
                                <span className={request.status === 'RELEASED' ? 'font-bold text-[#A67C00]' : request.status === 'REJECTED' ? 'font-bold text-rose-600' : 'font-bold text-amber-600'}>
                                  {request.status === 'RELEASED' ? 'Paid' : request.status === 'REJECTED' ? 'Rejected' : 'Under review'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
                            No payout requests match these filters.
                          </p>
                        )}
                      </div>
                    )}
                    {availableCommissionNgn > 0 ? (
                      <form onSubmit={submitCommissionPayout} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <label className="block flex-1 text-xs font-semibold text-slate-700">
                          Payout amount (₦)
                          <input
                            type="number"
                            min="1"
                            step="1"
                            max={availableCommissionNgn}
                            required
                            value={payoutAmount}
                            onChange={(event) => setPayoutAmount(event.target.value)}
                            className="form-control mt-2"
                          />
                        </label>
                        <button disabled={payoutBusy || busy} className="primary-button sm:w-auto">
                          <Banknote size={15} /> {payoutBusy ? 'Requesting…' : 'Request payout'}
                        </button>
                      </form>
                    ) : (
                      <p className="text-xs text-slate-500">
                        {pendingPayoutNgn > 0
                          ? 'Your full available commission is already in a pending payout request.'
                          : 'Earn commission from approved plans to request a payout.'}
                      </p>
                    )}
                  </section>
                  <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Registered customers</h2>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Customers who joined Fair Buy with your agent code.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowReferred((current) => !current)}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                        >
                          {showReferred ? 'Hide customers' : 'Show customers'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowReferred((current) => !current)}
                          className="rounded-lg bg-[#0B2545] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#12335c]"
                        >
                          {referredCustomers.length} signed up with your code
                        </button>
                      </div>
                    </div>
                    {showReferred && !referredCustomers.length && (
                      <p className="text-sm text-slate-500">
                        No customers have signed up with your code yet. Share your code to start earning.
                      </p>
                    )}
                    {showReferred && referredCustomers.length ? (
                      <div className="divide-y divide-slate-100">
                        {referredCustomers.map((customer) => (
                          <div key={customer.userId} className="flex items-center gap-3 py-4 first:pt-0 last:pb-0">
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
                              <UserRound size={17} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-800">{customer.fullName ?? 'Customer'}</p>
                              <p className="mt-1 text-xs text-slate-400">Joined {formatDate(customer.joinedAt)}</p>
                            </div>
                            <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${
                              customer.activationStatus === 'APPROVED'
                                ? 'bg-[#F5EBCC] text-[#A67C00]'
                                : customer.activationStatus === 'PENDING_APPROVAL'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-100 text-slate-500'
                            }`}>
                              {customer.activationStatus === 'APPROVED'
                                ? 'Active'
                                : customer.activationStatus === 'PENDING_APPROVAL'
                                  ? 'Under review'
                                  : 'Not activated'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>
                </>
              )}

              {(tab === 'Wallet' || tab === 'Earnings') && user.role === 'AGENT' && (
                <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                  <div className="mb-4">
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900">Commission history</h2>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      2% of the base product principal paid in each repayment made by customers using your code; the 5% installment markup is excluded.
                    </p>
                  </div>
                  {agentCommissions.length ? (
                    <div className="divide-y divide-slate-100">
                      {agentCommissions.map((commission) => (
                        <div key={commission.id} className="flex items-center gap-3 py-4 first:pt-0 last:pb-0">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                            <Wallet size={17} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">{commission.customerName}</p>
                            <p className="mt-1 text-xs text-slate-400">{formatDate(commission.createdAt)} · 2% of principal paid</p>
                          </div>
                          <span className="text-sm font-bold text-[#A67C00]">+{formatNaira(commission.amountNgn)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">No commissions have been earned yet.</p>
                  )}
                </section>
              )}
            </>
          )}

          {tab === 'Special Account' && (
            <SpecialAccountSection token={token} />
          )}

          {tab === 'Profile' && (
            <ProfilePanel
              user={user}
              customerProfile={customerProfile}
              token={token}
              onProfileUpdate={setCustomerProfile}
              onUserUpdate={(nextUser) => {
                setUser(nextUser)
                onUserUpdate(nextUser)
              }}
              onLogout={onLogout}
            />
          )}
        </div>
      </main>

      {tab === 'Overview' && (
        <nav aria-label="Quick navigation" className="fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-slate-200/80 bg-white/90 px-4 py-2 shadow-lg backdrop-blur-md lg:hidden">
          <button onClick={() => setTab('Overview')} className="text-[10px] font-bold text-[#A67C00]">Home</button>
          <button onClick={() => setTab('Shop')} aria-label="Open catalog" className="grid h-10 w-10 place-items-center rounded-full bg-[#0B2545] text-white shadow-md"><Plus size={19} /></button>
          <button onClick={() => openTab('Special Account')} className="text-[10px] font-bold text-slate-500">Special</button>
          <button onClick={() => setTab('Profile')} className="text-[10px] font-bold text-slate-500">Profile</button>
        </nav>
      )}

      {monthlyDue && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="monthly-lock-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
            <div className="mb-5 flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Clock3 size={20} /></span>
              <div>
                <h2 id="monthly-lock-title" className="text-lg font-semibold text-slate-950">Monthly ₦2,000 service charge due</h2>
                <p className="mt-1 text-sm leading-5 text-slate-500">Account access is paused until your payment is reviewed and approved.</p>
              </div>
            </div>
            {bank ? (
              <div className="mb-5 rounded-xl border border-slate-200 p-4">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Pay Gastine Supa Trade Limited</p>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div><dt className="text-[10px] text-slate-400">Account name</dt><dd className="mt-1 text-sm font-bold text-slate-800">{bank.accountName}</dd></div>
                  <div><dt className="text-[10px] text-slate-400">Bank</dt><dd className="mt-1 text-sm font-bold text-slate-800">{bank.bankName}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-[10px] text-slate-400">Account number</dt><dd className="mt-1 flex items-center justify-between gap-2 text-sm font-bold text-slate-900">{bank.accountNumber}<button type="button" onClick={() => void copy(bank.accountNumber)} className="rounded-lg bg-slate-100 px-3 py-2 text-xs">Copy</button></dd></div>
                </dl>
              </div>
            ) : <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">Company payment details could not be loaded.</p>}
            {monthlyPaymentPending ? (
              <div className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">
                <p>Your receipt is awaiting Admin review. Access will resume after approval.</p>
                <button type="button" disabled={busy} onClick={() => void refreshMonthlyStatus()} className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50">{busy ? 'Checking…' : 'Check payment status'}</button>
              </div>
            ) : (
              <form onSubmit={submitMonthlyPayment} className="space-y-4">
                {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
                <label className="block text-xs font-semibold text-slate-700">Sender name<input required minLength={2} maxLength={100} value={monthlySenderName} onChange={(event) => setMonthlySenderName(event.target.value)} className="form-control mt-2" /></label>
                <label className="block text-xs font-semibold text-slate-700">Narration<input required minLength={3} maxLength={100} value={monthlyReference} onChange={(event) => setMonthlyReference(event.target.value)} className="form-control mt-2" /></label>
                <label className="block text-xs font-semibold text-slate-700">Payment receipt<ReceiptInput file={monthlyReceipt} onFile={setMonthlyReceipt} className="mt-2" /></label>
                <button disabled={busy || !monthlyReceipt || !bank} className="primary-button w-full">{busy ? 'Submitting…' : 'Submit receipt for review'} <ArrowRight size={16} /></button>
              </form>
            )}
          </section>
        </div>
      )}

      {tab === 'Shop' && showTop && (
        <div className="fixed bottom-6 right-4 z-30 flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="grid h-10 w-10 place-items-center rounded-full border border-neutral-200 bg-white text-neutral-900 shadow-md transition hover:bg-neutral-100"
          >
            <ChevronUp size={17} />
          </button>
        </div>
      )}

      <CartCheckout
        key={user.id}
        open={cartOpen && cartOwnerId === user.id}
        entries={userCartEntries}
        token={token}
        bank={bank}
        busy={busy}
        initialDeliveryName={user.fullName}
        initialDeliveryPhone={customerProfile?.phoneNumber ?? ''}
        initialDeliveryAddress={customerProfile?.residentialAddress ?? ''}
        onClose={() => setCartOpen(false)}
        onChangeQuantity={changeCartQuantity}
        onRemove={removeCartEntry}
        onClear={clearCart}
        onSubmit={(details) => void checkoutCart(details)}
      />

      {showActivationModal && (
        <Modal title="₦2,000 account activation" onClose={() => setShowActivationModal(false)}>
          <ActivationCard
            status={user.activationStatus}
            bank={bank}
            isFormOpen={activationForm}
            setIsFormOpen={setActivationForm}
            senderName={senderName}
            setSenderName={setSenderName}
            reference={reference}
            setReference={setReference}
            receipt={receipt}
            setReceipt={setReceipt}
            busy={busy}
            onSubmit={submitActivation}
            onCopy={copy}
          />
        </Modal>
      )}

      {profilePreviewUrl && (
        <div
          onClick={() => setProfilePreviewUrl(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Profile picture preview"
        >
          <section
            onClick={(event) => event.stopPropagation()}
            className="relative w-11/12 max-w-sm rounded-2xl bg-white p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setProfilePreviewUrl(null)}
              aria-label="Close profile picture preview"
              className="absolute -right-2 -top-2 z-10 grid h-9 w-9 place-items-center rounded-full bg-white text-slate-700 shadow-xl transition hover:bg-slate-100"
            >
              <X size={20} />
            </button>
            <img
              src={profilePreviewUrl}
              alt={`${user.fullName} profile`}
              className="max-h-[50vh] w-full rounded-xl object-contain"
            />
          </section>
        </div>
      )}

      {showUnlockPrompt && (
        <Modal title="Account unlock required" onClose={() => setShowUnlockPrompt(false)}>
          <div className="rounded-2xl bg-[#0B2545] p-5 text-white shadow-lg">
            <p className="text-base font-semibold leading-7">
              Pay ₦2,000 to unlock your account in order to continue.
            </p>
          </div>
          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setShowUnlockPrompt(false)}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={openActivationPayment}
              className="flex-1 rounded-xl bg-[#C9A227] px-4 py-3 text-sm font-bold text-[#0B2545] transition hover:bg-[#D8B84B]"
            >
              Pay ₦2,000 Now
            </button>
          </div>
        </Modal>
      )}

      {selectedItem && !productModalReady && (
        <ProductPreviewLoading item={selectedItem} token={token} onCancel={closeProductDetails} />
      )}

      {selectedItem && productModalReady && (
        <Modal title="Product details" onClose={closeProductDetails}>
          <div className="mb-5 aspect-[4/3] overflow-hidden rounded-xl bg-slate-50">
            {selectedItem.imageUrl ? (
              <HoldPreview className="h-full w-full">
                <CatalogImage
                  path={selectedItem.imageUrl}
                  token={token}
                  alt={`${selectedItem.brand} ${selectedItem.model}`}
                  className="h-full w-full object-contain"
                  loadingSkeleton
                />
              </HoldPreview>
            ) : (
              <div className="grid h-full place-items-center text-sm text-slate-400">Product image unavailable</div>
            )}
          </div>
          <div className="mb-5 rounded-xl bg-[#F5EBCC] p-4">
            <p className="text-xs font-semibold text-slate-500">{selectedItem.brand} · {selectedItem.category}</p>
            <p className="mt-1 font-semibold text-slate-900">{selectedItem.model}</p>
            <dl className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-xs">
              <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Brand</dt><dd className="text-right font-semibold text-slate-700">{selectedItem.brand}</dd></div>
              <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Model</dt><dd className="text-right font-semibold text-slate-700">{selectedItem.model}</dd></div>
              <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{selectedItem.category.toLowerCase().includes('tv') ? 'Inches' : 'Size / dimensions'}</dt><dd className="text-right font-semibold text-slate-700">{selectedItem.inchesOrSize}</dd></div>
              {selectedItem.color && <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Color / variant</dt><dd className="text-right font-semibold text-slate-700">{selectedItem.color}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Condition</dt><dd className="text-right font-semibold text-slate-700">{selectedItem.condition}</dd></div>
              <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Base amount</dt><dd className="text-right font-semibold text-slate-700">{formatNaira(selectedItem.priceNgn)}</dd></div>
              <div className="flex justify-between text-sm"><dt className="font-bold text-slate-800">Total payable balance</dt><dd className="font-bold text-[#A67C00]">{formatNaira(Math.ceil(selectedItem.priceNgn * 1.05))}</dd></div>
            </dl>
          </div>
          <div className="mb-4 rounded-xl border border-slate-100 p-4">
            <h3 className="text-xs font-bold text-slate-800">Description</h3>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{selectedItem.description || 'No description available.'}</p>
          </div>
          {selectedItem.specs && (
            <div className="mb-4 rounded-xl border border-slate-100 p-4">
              <h3 className="text-xs font-bold text-slate-800">Specifications</h3>
              <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{selectedItem.specs}</p>
            </div>
          )}
          {selectedItem.sizeOptions.length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-bold text-slate-800">Choose your option</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {selectedItem.sizeOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setSelectedSize(option)}
                    className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
                      selectedSize === option
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => addToCart(selectedItem, selectedSize)}
            disabled={selectedItem.sizeOptions.length > 0 && !selectedSize}
            className="primary-button mb-4 w-full"
          >
            <ShoppingCart size={15} /> Add to cart
          </button>
          <div className="border-t border-slate-100 pt-4">
            <p className="mb-3 text-xs font-bold text-slate-700">Or start an installment plan directly</p>
          </div>
          <form onSubmit={createPlan} className="space-y-4">
            <label className="block text-sm font-semibold text-slate-700">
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
            <label className="block text-sm font-semibold text-slate-700">
              Number of payments
              <select
                key={frequency}
                value={periods}
                onChange={(event) => setPeriods(Number(event.target.value))}
                className="form-control mt-2"
              >
                {frequencyPeriodOptions[frequency].map((period) => (
                  <option key={period} value={period}>{period} {frequencyLabel[frequency]} payments</option>
                ))}
              </select>
            </label>
            <div className="flex items-center justify-between rounded-xl bg-[#F5EBCC] px-4 py-3">
              <span className="text-sm font-medium text-slate-600">{frequency === 'WEEKLY' && periods === 52 ? 'Weekly payment range' : 'Per payment'}</span>
              <span className="text-sm font-bold text-[#A67C00]">
                {paymentRangeText(Math.ceil(selectedItem.priceNgn * 1.05), frequency, periods)}
              </span>
            </div>
            {bank ? (
              <div className="rounded-xl border border-slate-200 p-3 text-xs">
                <p className="font-bold text-slate-700">First payment to {bank.accountName}</p>
                <p className="mt-1 text-slate-500">{bank.accountNumber} · {bank.bankName}</p>
                <p className="mt-2 font-bold text-[#A67C00]">First installment: {formatNaira(firstInstallmentAmount(Math.ceil(selectedItem.priceNgn * 1.05), frequency, periods))}</p>
              </div>
            ) : <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">Company payment details are unavailable.</p>}
            <label className="block text-xs font-semibold text-slate-700">Delivery recipient name<input required minLength={2} maxLength={150} value={planDeliveryName} onChange={(event) => setPlanDeliveryName(event.target.value)} className="form-control mt-2" /></label>
            <label className="block text-xs font-semibold text-slate-700">Delivery phone number<input required type="tel" minLength={7} maxLength={30} value={planDeliveryPhone} onChange={(event) => setPlanDeliveryPhone(event.target.value)} className="form-control mt-2" /></label>
            <label className="block text-xs font-semibold text-slate-700">Delivery address<textarea required minLength={5} maxLength={500} value={planDeliveryAddress} onChange={(event) => setPlanDeliveryAddress(event.target.value)} rows={3} className="form-control mt-2" /></label>
            <label className="block text-xs font-semibold text-slate-700">Sender name<input required minLength={2} maxLength={100} value={planSenderName} onChange={(event) => setPlanSenderName(event.target.value)} className="form-control mt-2" /></label>
            <label className="block text-xs font-semibold text-slate-700">Narration<input required minLength={2} maxLength={100} value={planPaymentReference} onChange={(event) => setPlanPaymentReference(event.target.value)} className="form-control mt-2" /></label>
            <label className="block text-xs font-semibold text-slate-700">First payment receipt<ReceiptInput file={planRequestReceipt} onFile={setPlanRequestReceipt} className="mt-2" /></label>
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
            <button disabled={busy || !planRequestReceipt || !bank} className="primary-button w-full">
              {busy ? 'Submitting…' : 'Submit plan request'} <ArrowRight size={16} />
            </button>
          </form>
        </Modal>
      )}

      {planRequestSuccess && (
        <Modal title="Plan request submitted" onClose={() => setPlanRequestSuccess('')}>
          <p role="status" className="text-sm leading-6 text-slate-600">{planRequestSuccess}</p>
          <button type="button" onClick={() => setPlanRequestSuccess('')} className="primary-button mt-5 w-full">Close</button>
        </Modal>
      )}

      {buyingTokens && (
        <Modal title="Choose a token pack" onClose={() => setBuyingTokens(false)}>
          <p className="mb-5 text-sm leading-6 text-slate-500">
            Top up your Fair Buy wallet and keep your next plan moving.
          </p>
          <div className="space-y-3">
            {tokenPlans.map((plan, index) => (
              <button
                key={plan.id}
                disabled={busy}
                onClick={() => {
                  setSelectedTokenPlan(plan)
                  setBuyingTokens(false)
                }}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-4 text-left transition hover:border-[#C9A227] hover:bg-[#F5EBCC] disabled:opacity-60"
              >
                <span className="flex items-center gap-3">
                  <span className={`grid h-10 w-10 place-items-center rounded-xl ${index === 2 ? 'bg-[#0B2545] text-white' : 'bg-[#F5EBCC] text-[#A67C00]'}`}>
                    <Sparkles size={18} />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-slate-800">{plan.name}</span>
                    <span className="mt-1 block text-xs text-slate-500">{plan.tokens} tokens</span>
                  </span>
                </span>
                <span className="text-sm font-bold text-slate-800">{formatNaira(plan.amountNgn)}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {selectedTokenPlan && (
        <Modal title={`Pay for ${selectedTokenPlan.name} tokens`} onClose={() => setSelectedTokenPlan(null)}>
          <div className="mb-5 rounded-xl bg-[#F5EBCC] p-4">
            <p className="text-sm font-bold text-[#A67C00]">{selectedTokenPlan.tokens} tokens</p>
            <p className="mt-1 text-xs text-slate-600">Transfer exactly {formatNaira(selectedTokenPlan.amountNgn)} to the Fair Buy company account.</p>
          </div>
          {bank ? (
            <div className="mb-5 rounded-xl border border-slate-200 p-4">
              <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Company account</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-[10px] text-slate-400">Bank</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-800">{bank.bankName}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-slate-400">Account name</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-800">{bank.accountName}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[10px] text-slate-400">Account number</dt>
                  <dd className="mt-1 flex items-center justify-between gap-3">
                    <span className="text-lg font-bold tracking-wider text-slate-900">{bank.accountNumber}</span>
                    <button type="button" onClick={() => void copy(bank.accountNumber)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200">
                      <Copy size={13} /> Copy
                    </button>
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              Company bank details are unavailable. Please contact Fair Buy before making a payment.
            </p>
          )}
          <form onSubmit={submitTokenPayment} className="space-y-4">
            <p className="text-xs leading-5 text-slate-500">
              After transferring, enter the payment details and upload your receipt. Your tokens remain pending until an administrator confirms payment.
            </p>
            <label className="block text-xs font-semibold text-slate-700">
              Sender name
              <input required minLength={2} maxLength={100} value={tokenSenderName} onChange={(event) => setTokenSenderName(event.target.value)} className="form-control mt-2" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Narration
              <input required minLength={2} maxLength={100} value={tokenReference} onChange={(event) => setTokenReference(event.target.value)} className="form-control mt-2" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Payment receipt
              <ReceiptInput file={tokenReceipt} onFile={setTokenReceipt} />
            </label>
            <button disabled={busy || !tokenReceipt || !bank} className="primary-button w-full">
              {busy ? 'Submitting receipt…' : 'Submit receipt for review'} <ArrowRight size={16} />
            </button>
          </form>
        </Modal>
      )}

      {selectedWithdrawal && (
        <Modal title="Withdrawal details" onClose={() => setSelectedWithdrawal(null)}>
          <div className="space-y-3">
            <div className="rounded-xl bg-[#F5EBCC] px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#A67C00]">Amount</p>
              <p className="mt-0.5 text-xl font-black text-[#0B2545]">{formatNaira(selectedWithdrawal.amountNgn)}</p>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Type</dt>
                <dd className="font-bold text-slate-800">
                  {selectedWithdrawal.type === 'SPECIAL_ACCOUNT'
                    ? 'Special Account withdrawal'
                    : selectedWithdrawal.type === 'CASH'
                      ? 'Cash (commission)'
                      : 'Item'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Status</dt>
                <dd className={
                  selectedWithdrawal.status === 'RELEASED'
                    ? 'font-bold text-[#A67C00]'
                    : selectedWithdrawal.status === 'REJECTED'
                      ? 'font-bold text-rose-600'
                      : 'font-bold text-amber-600'
                }>
                  {selectedWithdrawal.status === 'RELEASED'
                    ? 'Approved & paid'
                    : selectedWithdrawal.status === 'REJECTED'
                      ? 'Rejected'
                      : 'Awaiting admin review'}
                </dd>
              </div>
              {selectedWithdrawal.type === 'ITEM' && selectedWithdrawal.item && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Selected item</dt>
                  <dd className="font-bold text-slate-800">{selectedWithdrawal.item.brand} {selectedWithdrawal.item.model}</dd>
                </div>
              )}
              {customerProfile && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Bank</dt>
                    <dd className="font-bold text-slate-800">{customerProfile.bankName || '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Account name</dt>
                    <dd className="font-bold text-slate-800">{customerProfile.bankAccountName || '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Account number</dt>
                    <dd className="font-bold text-slate-800">{customerProfile.bankAccountNumber || '—'}</dd>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Reference ID</dt>
                <dd className="font-mono text-[11px] font-bold text-slate-800">{selectedWithdrawal.id}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Submitted</dt>
                <dd className="font-bold text-slate-800">{formatDateTime(selectedWithdrawal.createdAt)}</dd>
              </div>
              {selectedWithdrawal.reviewedAt && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Processed</dt>
                  <dd className="font-bold text-slate-800">{formatDateTime(selectedWithdrawal.reviewedAt)}</dd>
                </div>
              )}
            </dl>
          </div>
        </Modal>
      )}

      {customerServiceOpen && (
        <Modal
          title="Customer Service & Contact"
          onClose={() => {
            setCustomerServiceOpen(false)
            setCopiedContact('')
            setContactCopyError('')
          }}
        >
          {customerServiceContact ? (
            <>
              <div className="mb-5 rounded-xl bg-[#F5EBCC] p-4">
                <p className="text-sm font-bold text-slate-900">{customerServiceContact.companyName}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">Contact our customer care team for help with your Fair Buy account.</p>
              </div>
              <div className="space-y-3">
                {customerServiceContact.phones.map(({ label, number }) => (
                  <div key={number} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                      <a href={`tel:${number}`} className="mt-1 inline-block text-sm font-bold text-[#A67C00]">{number}</a>
                      {copiedContact === number && <p role="status" className="mt-1 text-[11px] text-[#A67C00]">Copied to clipboard.</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyContact(number)}
                      aria-label={`Copy ${label}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200"
                    >
                      <Copy size={14} /> Copy
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-slate-500">{customerServiceContact.email.label}</p>
                    <a href={`mailto:${customerServiceContact.email.address}`} className="mt-1 inline-block break-all text-sm font-bold text-[#A67C00]">{customerServiceContact.email.address}</a>
                    {copiedContact === customerServiceContact.email.address && <p role="status" className="mt-1 text-[11px] text-[#A67C00]">Copied to clipboard.</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyContact(customerServiceContact.email.address)}
                    aria-label={`Copy ${customerServiceContact.email.label}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200"
                  >
                    <Copy size={14} /> Copy
                  </button>
                </div>
              </div>
              {contactCopyError && <p role="alert" className="mt-3 text-xs text-rose-700">{contactCopyError}</p>}
            </>
          ) : showSupportSkeleton ? (
            <OverlaySkeleton rows={3} />
          ) : (
            <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
              Contact details are unavailable right now. Please try again later.
            </p>
          )}
        </Modal>
      )}

      {remittancePlan && remittanceInfo && (
        <Modal title="Make a payment" onClose={() => { setRemittancePlan(null); setRemitTokenRequest(false) }}>
          <p className="mb-4 text-sm leading-6 text-slate-500">
            Submit your payment receipt for <strong>{remittancePlan.item ? `${remittancePlan.item.brand} ${remittancePlan.item.model}` : 'your installment plan'}</strong>.
          </p>
          {bank ? (
            <div className="mb-4 rounded-xl border border-slate-200 p-4">
              <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Pay Gastine Supa Trade Limited</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="text-[10px] text-slate-400">Account name</dt><dd className="mt-1 text-sm font-bold text-slate-800">{bank.accountName}</dd></div>
                <div><dt className="text-[10px] text-slate-400">Bank</dt><dd className="mt-1 text-sm font-bold text-slate-800">{bank.bankName}</dd></div>
                <div className="sm:col-span-2"><dt className="text-[10px] text-slate-400">Account number</dt><dd className="mt-1 flex items-center justify-between gap-2 text-sm font-bold text-slate-900">{bank.accountNumber}<button type="button" onClick={() => void copy(bank.accountNumber)} className="rounded-lg bg-slate-100 px-3 py-2 text-xs">Copy</button></dd></div>
              </dl>
            </div>
          ) : <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">Company payment details could not be loaded. Please contact Fair Buy before making a payment.</p>}
          <dl className="mb-4 space-y-1.5 rounded-xl bg-[#F5EBCC] px-4 py-3 text-xs">
            <div className="flex justify-between"><dt className="text-slate-500">Remaining balance</dt><dd className="font-semibold text-slate-700">{formatNaira(remittanceInfo.remaining)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Per payment</dt><dd className="font-semibold text-slate-700">{formatNaira(remittanceInfo.unit)}</dd></div>
            {remittanceInfo.pendingTotal > 0 && (
              <div className="flex justify-between"><dt className="text-slate-500">Already under review</dt><dd className="font-semibold text-amber-700">{formatNaira(remittanceInfo.pendingTotal)}</dd></div>
            )}
          </dl>
          {(() => {
            const paidHistory = [...remittancePlan.remittances]
              .sort((a, b) => safeDate(b.createdAt).getTime() - safeDate(a.createdAt).getTime())
            return paidHistory.length > 0 ? (
              <div className="mb-4">
                <p className="mb-2 text-xs font-bold text-slate-700">Payments made</p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-100">
                  {paidHistory.map((entry, index) => (
                    <div key={entry.id} className={`flex items-center gap-3 px-3 py-2.5 text-xs ${index ? 'border-t border-slate-100' : ''}`}>
                      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${entry.status === 'CONFIRMED' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-amber-50 text-amber-600'}`}>
                        {entry.status === 'CONFIRMED' ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}
                      </span>
                      <span className="min-w-0 flex-1 text-[10px] text-slate-400">{formatDateTime(entry.createdAt)}</span>
                      <span className="text-right">
                        <span className="block font-bold text-slate-800">{formatNaira(entry.amountNgn)}</span>
                        <span className={`text-[10px] ${entry.status === 'CONFIRMED' ? 'text-[#A67C00]' : 'text-amber-600'}`}>
                          {entry.status === 'CONFIRMED' ? 'Confirmed' : 'Under review'}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mb-4 text-xs text-slate-400">No payments have been made on this plan yet.</p>
            )
          })()}
          <form onSubmit={submitRemittance} className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm">
              <span className="font-medium text-slate-600">Total to pay now</span>
              <span className="font-bold text-[#A67C00]">{formatNaira(remittanceInfo.unit)}</span>
            </div>
            <p className="-mt-2 text-center text-[10px] text-slate-400">
              Item portion {formatNaira(Math.round((remittanceInfo.unit / 1.05) * 100) / 100)} + 5% plan charge. Rewards are earned on the item portion.
            </p>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#e3d5a1] bg-[#F5EBCC]/50 px-4 py-3 text-sm transition hover:bg-[#F5EBCC]">
              <input
                type="checkbox"
                checked={remitTokenRequest}
                onChange={(event) => setRemitTokenRequest(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#C9A227]"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-slate-700">Request Token with this Payment</span>
                <span className="mt-0.5 block text-xs font-normal leading-5 text-slate-500">
                  Ask Admin to issue 1 token when confirming this payment. The request is sent with your receipt.
                </span>
              </span>
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Payment receipt
              <ReceiptInput file={remittanceReceipt} onFile={setRemittanceReceipt} />
            </label>
            <button disabled={busy || !remittanceReceipt} className="primary-button w-full">
              {busy ? 'Submitting…' : 'Submit payment'} <ArrowRight size={16} />
            </button>
          </form>
        </Modal>
      )}

      {breakdownPlan && (() => {
        const plan = plans.find((entry) => entry.id === breakdownPlan.id) ?? breakdownPlan
        const unit = plan.amountPerPeriodNgn
        const pendingTotal = plan.remittances
          .filter((entry) => entry.status === 'PENDING')
          .reduce((sum, entry) => sum + entry.amountNgn, 0)
        const paidSoFar = plan.remittances
          .filter((entry) => entry.status === 'CONFIRMED')
          .reduce((sum, entry) => sum + entry.amountNgn, 0)
        const remaining = Math.max(0, plan.totalPriceNgn - paidSoFar - pendingTotal)
        const isFiftyTwoWeekPlan = plan.frequency === 'WEEKLY' && plan.totalPeriods === 52
        const pendingPeriods = isFiftyTwoWeekPlan && pendingTotal > 0
          ? countFiftyTwoWeekPayments(plan.totalPriceNgn, plan.periodsPaid, pendingTotal)
          : 0
        const schedulePendingPeriods = pendingTotal > 0
          ? isFiftyTwoWeekPlan
            ? pendingPeriods ?? 0
            : Math.min(plan.totalPeriods, Math.floor(pendingTotal / plan.amountPerPeriodNgn))
          : 0
        const maxUnits = isFiftyTwoWeekPlan
          ? Math.max(0, plan.totalPeriods - plan.periodsPaid - (pendingPeriods ?? 0))
          : Math.max(1, Math.min(Math.floor(remaining / unit), plan.totalPeriods - plan.periodsPaid))
        const maxAheadAmount = isFiftyTwoWeekPlan
          ? fiftyTwoWeekPaymentSum(plan.totalPriceNgn, plan.periodsPaid + (pendingPeriods ?? 0), maxUnits)
          : maxUnits * unit
        const history = [...plan.remittances].sort((a, b) => safeDate(b.createdAt).getTime() - safeDate(a.createdAt).getTime())
        const itemBrand = plan.item?.brand ?? 'Fair Buy'
        const itemModel = plan.item?.model ?? 'installment plan'
        const itemCategory = plan.item?.category ?? ''
        const itemImage = plan.item?.imageUrl ?? ''
        return (
          <Modal title="Plan breakdown" onClose={() => setBreakdownPlan(null)}>
            <div className="relative mb-5 overflow-hidden rounded-2xl border border-slate-100 bg-[#0B2545] p-4 text-white">
              <div className="flex items-start gap-4">
                <span className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-white/10">
                  {itemImage && (
                    <CatalogImage path={itemImage} token={token} alt={`${itemBrand} ${itemModel}`} className="h-full w-full object-cover" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#E3C05C]">{itemBrand}{itemCategory ? ` · ${itemCategory}` : ''}</p>
                  <p className="mt-1 truncate text-base font-semibold">{itemModel}</p>
                  <dl className="mt-2 space-y-1 text-[11px] text-[#c8d4e6]">
                    <div className="flex justify-between gap-4"><dt>Base price</dt><dd className="font-semibold text-white">{formatNaira(Math.round((plan.totalPriceNgn / 1.05) * 100) / 100)}</dd></div>
                    <div className="flex justify-between gap-4"><dt>Total plan amount</dt><dd className="font-bold text-[#E3C05C]">{formatNaira(plan.totalPriceNgn)}</dd></div>
                  </dl>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wide text-[#c8d4e6]">
                <span>{plan.periodsPaid} of {plan.totalPeriods} paid</span>
                <span>{Math.min(100, Math.round((plan.periodsPaid / plan.totalPeriods) * 100))}%</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-[#E3C05C]" style={{ width: `${Math.min(100, Math.round((plan.periodsPaid / plan.totalPeriods) * 100))}%` }} />
              </div>
              <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-bold ${plan.status === 'ACTIVE' ? 'bg-white/15 text-[#E3C05C]' : 'bg-white/10 text-white/70'}`}>
                {plan.status === 'ACTIVE' ? 'In progress' : 'Completed'}
              </span>
            </div>
            {history.length > 0 && (
              <div className="mb-5">
                <p className="mb-2 text-xs font-bold text-slate-700">Payment history</p>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-100">
                  {history.map((entry, index) => (
                    <div key={entry.id} className={`flex items-center gap-3 px-3 py-2.5 text-xs ${index ? 'border-t border-slate-100' : ''}`}>
                      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${entry.status === 'CONFIRMED' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-amber-50 text-amber-600'}`}>
                        {entry.status === 'CONFIRMED' ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}
                      </span>
                      <span className="min-w-0 flex-1 text-[10px] text-slate-400">{formatDate(entry.createdAt)}</span>
                      <span className="text-right">
                        <span className="block font-bold text-slate-800">{formatNaira(entry.amountNgn)}</span>
                        <span className={`text-[10px] ${entry.status === 'CONFIRMED' ? 'text-[#A67C00]' : 'text-amber-600'}`}>
                          {entry.status === 'CONFIRMED' ? 'Confirmed' : 'Under review'}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <dl className="space-y-2 rounded-xl bg-[#F5EBCC] px-4 py-4 text-xs">
              <div className="flex justify-between"><dt className="text-slate-500">Item price</dt><dd className="font-semibold text-slate-700">{formatNaira(Math.round((plan.totalPriceNgn / 1.05) * 100) / 100)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">5% plan charge</dt><dd className="font-semibold text-slate-700">{formatNaira(Math.round((plan.totalPriceNgn - plan.totalPriceNgn / 1.05) * 100) / 100)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Total plan amount</dt><dd className="font-bold text-slate-800">{formatNaira(plan.totalPriceNgn)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Paid so far</dt><dd className="font-semibold text-slate-700">{formatNaira(paidSoFar)}</dd></div>
              {pendingTotal > 0 && (
                <div className="flex justify-between"><dt className="text-slate-500">Under review</dt><dd className="font-semibold text-amber-700">{formatNaira(pendingTotal)}</dd></div>
              )}
              <div className="flex justify-between border-t border-[#e3d5a1] pt-2"><dt className="font-bold text-slate-700">Remaining balance</dt><dd className="font-bold text-[#A67C00]">{formatNaira(remaining)}</dd></div>
            </dl>
            <div className="mt-4 rounded-xl border border-slate-200 px-4 py-3 text-xs">
              <p className="font-bold text-slate-700">Payment schedule</p>
              <p className="mt-1 text-slate-500">
                {plan.totalPeriods} {frequencyLabel[plan.frequency]} payments of {paymentRangeText(plan.totalPriceNgn, plan.frequency, plan.totalPeriods)} · {plan.periodsPaid} of {plan.totalPeriods} paid
              </p>
            </div>
            <InstallmentSchedule plan={plan} pendingPeriods={schedulePendingPeriods} />
            {plan.status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => {
                  setBreakdownPlan(null)
                  setRemittancePlan(plan)
                }}
                className="primary-button mt-5 w-full"
              >
                {pendingTotal ? 'Pay ahead' : 'Make payment'} <ArrowRight size={16} />
              </button>
            )}
            {plan.status === 'ACTIVE' && maxUnits > 1 && (
              <p className="mt-2 text-center text-[10px] text-slate-400">
                You can pay up to {maxUnits} payments ahead ({formatNaira(maxAheadAmount)}).
              </p>
            )}
            {plan.status === 'COMPLETED' && (() => {
              const claim = itemClaims.find((entry) => entry.planId === plan.id)
              return (
                <section className="mt-5 rounded-xl border border-[#E5D9A8] bg-[#FDFBF3] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900">Claim this item</h3>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      claim?.status === 'CLAIMED' ? 'bg-emerald-50 text-emerald-700'
                        : claim?.status === 'CLAIM_REQUESTED' ? 'bg-amber-50 text-amber-700'
                        : claim?.status === 'REJECTED' ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-500'}`}>
                      {claim?.status === 'CLAIMED' ? 'Claimed'
                        : claim?.status === 'CLAIM_REQUESTED' ? 'Claim requested · awaiting pickup'
                        : claim?.status === 'REJECTED' ? 'Claim rejected'
                        : 'Unclaimed'}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Item</dt><dd className="text-right font-semibold text-slate-700">{itemBrand} {itemModel}{plan.item?.inchesOrSize ? ` · ${plan.item.inchesOrSize}` : ''}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Category</dt><dd className="text-right font-semibold text-slate-700">{itemCategory || '—'}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Plan reference</dt><dd className="text-right font-mono text-[11px] font-semibold text-slate-700">{plan.id.slice(0, 8).toUpperCase()}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Paid</dt><dd className="text-right font-semibold text-slate-700">{formatNaira(plan.totalPriceNgn)} fully paid</dd></div>
                  </dl>
                  {!claim && (
                    <button
                      type="button"
                      disabled={claimBusy}
                      onClick={() => void submitItemClaim(plan)}
                      className="primary-button mt-4 w-full"
                    >
                      {claimBusy ? 'Submitting…' : 'Claim Item'}
                    </button>
                  )}
                  {claim?.status === 'CLAIM_REQUESTED' && (
                    <p className="mt-3 text-[11px] leading-5 text-slate-500">
                      Your claim was sent to Admin on {formatDate(claim.requestedAt)}. Your payment history above stays on file — visit the office with a valid ID to collect your item.
                    </p>
                  )}
                  {claim?.status === 'CLAIMED' && (
                    <p className="mt-3 text-[11px] leading-5 text-emerald-700 font-semibold">
                      Item claimed on {claim.reviewedAt ? formatDate(claim.reviewedAt) : formatDate(claim.requestedAt)}. Congratulations — enjoy your purchase!
                    </p>
                  )}
                  {claim?.status === 'REJECTED' && (
                    <p className="mt-3 text-[11px] leading-5 text-rose-700">
                      Admin could not process this claim. Please contact Fair Buy customer care.
                    </p>
                  )}
                </section>
              )
            })()}
          </Modal>
        )
      })()}
    </div>
  )
}

function ProfilePanel({
  user,
  customerProfile,
  token,
  onProfileUpdate,
  onUserUpdate,
  onLogout,
}: {
  user: User
  customerProfile: CustomerProfile | null | undefined
  token: string
  onProfileUpdate: (profile: CustomerProfile) => void
  onUserUpdate: (user: User) => void
  onLogout: () => void
}) {
  const [editingSection, setEditingSection] = useState('')
  const [profileDraft, setProfileDraft] = useState<Partial<CustomerProfile>>({})
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const avatarInputRef = useRef<HTMLInputElement>(null)

  function beginEdit(section: string, fields: { key: keyof CustomerProfile }[]) {
    if (!customerProfile) return
    setEditingSection(section)
    setProfileError('')
    setProfileDraft(Object.fromEntries(fields.map(({ key }) => [key, customerProfile[key]])))
  }

  async function saveProfile() {
    setProfileBusy(true)
    setProfileError('')
    try {
      const result = await api<{ customerProfile: CustomerProfile }>('/auth/profile', token, {
        method: 'PATCH',
        body: JSON.stringify(profileDraft),
      })
      onProfileUpdate(result.customerProfile)
      setEditingSection('')
      setProfileDraft({})
    } catch (issue) {
      setProfileError(issue instanceof Error ? issue.message : 'Your profile could not be saved.')
    } finally {
      setProfileBusy(false)
    }
  }

  async function saveAvatar(file?: File) {
    if (!file) return
    setAvatarBusy(true)
    setAvatarError('')
    try {
      const avatarUrl = await uploadCloudinaryImage(file, token, 'avatar')
      const result = await api<{ customerProfile: CustomerProfile; user: User }>('/auth/profile', token, {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl }),
      })
      onProfileUpdate(result.customerProfile)
      onUserUpdate(result.user)
    } catch (issue) {
      setAvatarError(issue instanceof Error ? issue.message : 'Your profile picture could not be saved.')
    } finally {
      setAvatarBusy(false)
      if (avatarInputRef.current) avatarInputRef.current.value = ''
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true)
    setAvatarError('')
    try {
      const result = await api<{ customerProfile: CustomerProfile; user: User }>('/auth/profile', token, {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: '' }),
      })
      onProfileUpdate(result.customerProfile)
      onUserUpdate(result.user)
    } catch (issue) {
      setAvatarError(issue instanceof Error ? issue.message : 'Your profile picture could not be removed.')
    } finally {
      setAvatarBusy(false)
    }
  }

  const accountFields = [
    { label: 'Full name', value: user.fullName },
    { label: 'Email address', value: user.email },
    { label: 'Username', value: user.username || 'Not set' },
    { label: 'Account ID', value: user.id },
    { label: 'AC Code', value: user.acCode ?? 'Pending' },
    { label: 'Account role', value: formatProfileValue(user.role) },
    { label: 'Activation status', value: formatProfileValue(user.activationStatus) },
    { label: 'Token balance', value: user.tokenBalance.toLocaleString('en-NG') },
    { label: 'Account created', value: formatDate(user.createdAt) },
  ]

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-5 rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#0B192C] via-[#0F2342] to-[#091526] p-5 shadow-[0_16px_40px_-24px_rgba(0,0,0,.7)] sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="flex items-center gap-4">
          <div className="relative h-14 w-14 shrink-0">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={avatarBusy}
              aria-label="Change profile picture"
              className="grid h-full w-full cursor-pointer place-items-center overflow-hidden rounded-2xl border border-[#D4AF37]/50 bg-[#0F2342] text-[#F5D061] disabled:cursor-wait disabled:opacity-70"
            >
              {avatarBusy ? (
                <LoaderCircle size={22} className="animate-spin" />
              ) : user.avatarUrl ? (
                <AvatarImage
                  avatarUrl={user.avatarUrl}
                  fullName={user.fullName}
                  className="h-full w-full rounded-2xl object-cover"
                  fallback={<UserRound size={28} />}
                />
              ) : (
                <UserRound size={28} />
              )}
            </button>
            <span className="pointer-events-none absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-[#0B192C] bg-[#D4AF37] text-[#0B192C]">
              <Camera size={10} />
            </span>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => void saveAvatar(event.target.files?.[0])}
            />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">{user.fullName}</h2>
            <p className="mt-1 text-sm text-slate-300">{user.email}</p>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-2.5 py-1 text-[10px] font-bold text-[#F5D061]">
            <ShieldCheck size={12} /> Click a detail to edit
            </span>
            {avatarError && <p role="alert" className="mt-2 text-xs text-rose-300">{avatarError}</p>}
            {user.avatarUrl && (
              <button type="button" disabled={avatarBusy} onClick={() => void removeAvatar()} className="mt-2 block text-[10px] font-bold text-[#F5D061] hover:text-white disabled:opacity-50">
                Remove photo
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-4 py-3 text-sm font-bold text-[#F5D061] transition hover:bg-[#D4AF37] hover:text-[#0B192C] sm:self-auto"
        >
          <LogOut size={16} /> Log out
        </button>
      </section>

      <ProfileSection title="Account information" fields={accountFields} />

      {customerProfile === undefined ? (
        <section className="rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#0B192C] via-[#0F2342] to-[#091526] p-6 text-sm text-slate-300 shadow-[0_16px_40px_-24px_rgba(0,0,0,.7)]">
          Loading your registration details…
        </section>
      ) : customerProfile ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <ProfileSection
            title="Personal details"
            fields={[
              { label: 'Gender', value: formatProfileValue(customerProfile.gender) },
              { label: 'Date of birth', value: customerProfile.dateOfBirth },
              { label: 'Phone number', value: customerProfile.phoneNumber },
              { label: 'Residential address', value: customerProfile.residentialAddress },
              { label: 'State of origin', value: customerProfile.stateOfOrigin },
              { label: 'Marital status', value: formatProfileValue(customerProfile.maritalStatus) },
            ]}
            editableFields={[
              { key: 'gender', label: 'Gender' },
              { key: 'dateOfBirth', label: 'Date of birth' },
              { key: 'phoneNumber', label: 'Phone number' },
              { key: 'residentialAddress', label: 'Residential address' },
              { key: 'stateOfOrigin', label: 'State of origin' },
              { key: 'maritalStatus', label: 'Marital status' },
            ]}
            editing={editingSection === 'Personal details'}
            draft={profileDraft}
            busy={profileBusy}
            error={profileError}
            onEdit={() => beginEdit('Personal details', [
              { key: 'gender' }, { key: 'dateOfBirth' }, { key: 'phoneNumber' },
              { key: 'residentialAddress' }, { key: 'stateOfOrigin' }, { key: 'maritalStatus' },
            ])}
            onChange={(key, value) => setProfileDraft((current) => ({ ...current, [key]: value }))}
            onSave={() => void saveProfile()}
            onCancel={() => { setEditingSection(''); setProfileDraft({}); setProfileError('') }}
          />
          <ProfileSection
            title="Next of kin"
            fields={[
              { label: 'Full name', value: customerProfile.nextOfKinName },
              { label: 'Phone number', value: customerProfile.nextOfKinPhone },
              { label: 'Relationship', value: customerProfile.nextOfKinRelationship },
            ]}
            editableFields={[
              { key: 'nextOfKinName', label: 'Full name' },
              { key: 'nextOfKinPhone', label: 'Phone number' },
              { key: 'nextOfKinRelationship', label: 'Relationship' },
            ]}
            editing={editingSection === 'Next of kin'}
            draft={profileDraft}
            busy={profileBusy}
            error={profileError}
            onEdit={() => beginEdit('Next of kin', [
              { key: 'nextOfKinName' }, { key: 'nextOfKinPhone' }, { key: 'nextOfKinRelationship' },
            ])}
            onChange={(key, value) => setProfileDraft((current) => ({ ...current, [key]: value }))}
            onSave={() => void saveProfile()}
            onCancel={() => { setEditingSection(''); setProfileDraft({}); setProfileError('') }}
          />
          <ProfileSection
            title="Bank information"
            fields={[
              { label: 'Account name', value: customerProfile.bankAccountName },
              { label: 'Bank name', value: customerProfile.bankName },
              { label: 'Account number', value: customerProfile.bankAccountNumber },
            ]}
            editableFields={[
              { key: 'bankAccountName', label: 'Account name' },
              { key: 'bankName', label: 'Bank name' },
              { key: 'bankAccountNumber', label: 'Account number' },
            ]}
            editing={editingSection === 'Bank information'}
            draft={profileDraft}
            busy={profileBusy}
            error={profileError}
            onEdit={() => beginEdit('Bank information', [
              { key: 'bankAccountName' }, { key: 'bankName' }, { key: 'bankAccountNumber' },
            ])}
            onChange={(key, value) => setProfileDraft((current) => ({ ...current, [key]: value }))}
            onSave={() => void saveProfile()}
            onCancel={() => { setEditingSection(''); setProfileDraft({}); setProfileError('') }}
          />
          <ProfileSection
            title="Registration details"
            fields={[
              { label: 'Agent/Marketer code', value: customerProfile.agentMarketerCode },
            ]}
          />
        </div>
      ) : (
        <section className="rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#0B192C] via-[#0F2342] to-[#091526] p-6 shadow-[0_16px_40px_-24px_rgba(0,0,0,.7)]">
          <h3 className="text-sm font-semibold text-[#F5D061]">Registration details</h3>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            No additional registration details are associated with this account.
          </p>
        </section>
      )}

      <p className="px-1 text-xs leading-5 text-slate-300">
        Click any personal, next-of-kin, or bank detail to edit it.
      </p>
    </div>
  )
}

function ProfileSection({
  title,
  fields,
  editableFields,
  editing,
  draft,
  busy,
  error,
  onEdit,
  onChange,
  onSave,
  onCancel,
}: {
  title: string
  fields: { label: string; value: string }[]
  editableFields?: { key: keyof CustomerProfile; label: string }[]
  editing?: boolean
  draft?: Partial<CustomerProfile>
  busy?: boolean
  error?: string
  onEdit?: () => void
  onChange?: (key: keyof CustomerProfile, value: string) => void
  onSave?: () => void
  onCancel?: () => void
}) {
  return (
    <section className="rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-[#0B192C] via-[#0F2342] to-[#091526] p-5 shadow-[0_16px_40px_-24px_rgba(0,0,0,.7)] sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-[#F5D061]">{title}</h3>
        {editableFields && !editing && (
          <button type="button" onClick={onEdit} className="text-xs font-bold text-[#F5D061] hover:text-white">Edit</button>
        )}
      </div>
      <dl className="grid gap-x-6 sm:grid-cols-2">
        {fields.map((field, index) => {
          const editable = editableFields?.[index]
          return (
          <div key={field.label} onClick={!editing ? onEdit : undefined} className={`border-t border-white/10 py-3 first:border-t-0 ${editable && !editing ? 'cursor-pointer' : ''}`}>
            <dt className="text-[11px] font-medium text-slate-300">{field.label}</dt>
            {editing && editable ? (
              <input
                value={String(draft?.[editable.key] ?? '')}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => onChange?.(editable.key, event.target.value)}
                className="form-control mt-2"
              />
            ) : (
              <dd className="mt-1 break-words text-sm font-semibold text-white">{field.value}</dd>
            )}
          </div>
        )})}
      </dl>
      {editing && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {error && <p role="alert" className="w-full text-xs text-rose-300">{error}</p>}
          <button type="button" disabled={busy} onClick={onSave} className="primary-button">{busy ? 'Saving…' : 'Save details'}</button>
          <button type="button" disabled={busy} onClick={onCancel} className="text-xs font-bold text-slate-300 hover:text-white">Cancel</button>
        </div>
      )}
    </section>
  )
}

function formatProfileValue(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function ActivationCard({
  status,
  bank,
  isFormOpen,
  setIsFormOpen,
  senderName,
  setSenderName,
  reference,
  setReference,
  receipt,
  setReceipt,
  busy,
  onSubmit,
  onCopy,
}: {
  status: User['activationStatus']
  bank: BankDetails | null
  isFormOpen: boolean
  setIsFormOpen: (open: boolean) => void
  senderName: string
  setSenderName: (name: string) => void
  reference: string
  setReference: (reference: string) => void
  receipt: File | null
  setReceipt: (file: File | null) => void
  busy: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCopy: (value: string) => void
}) {
  const pending = status === 'PENDING_APPROVAL'
  return (
    <section className={`mb-8 overflow-hidden rounded-[1.4rem] border ${pending ? 'border-amber-200 bg-[#fffaf0]' : 'border-[#E5D9A8] bg-white'}`}>
      <div className="grid lg:grid-cols-[1fr_.85fr]">
        <div className="p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${pending ? 'bg-amber-100 text-amber-700' : 'bg-[#F5EBCC] text-[#A67C00]'}`}>
              {pending ? <Clock3 size={21} /> : <ShieldCheck size={21} />}
            </span>
            <div>
              <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.12em] ${pending ? 'bg-amber-100 text-amber-800' : 'bg-[#F5EBCC] text-[#A67C00]'}`}>
                {pending ? 'Under review' : 'One-time activation'}
              </span>
              <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">
                {pending ? 'Payment submitted — awaiting Admin verification' : 'Activate your Fair Buy account'}
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-6 text-slate-600">
                {pending
                  ? 'Your ₦2,000 receipt is with our team. Shopping, tokens, and installment plans will unlock as soon as it’s approved.'
                  : 'Make a one-time ₦2,000 payment to activate your account and unlock the full Fair Buy experience.'}
              </p>
            </div>
          </div>
          {!pending && (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <BankField label="Bank name" value={bank?.bankName ?? 'Loading…'} onCopy={onCopy} />
              <BankField label="Account name" value={bank?.accountName ?? 'Loading…'} onCopy={onCopy} />
              <BankField label="Account number" value={bank?.accountNumber ?? 'Loading…'} onCopy={onCopy} />
              <div className="rounded-xl border border-slate-100 bg-[#F5EBCC] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Activation fee</p>
                <p className="mt-1 text-sm font-bold text-slate-800">₦2,000 <span className="text-xs font-medium text-slate-400">one-time</span></p>
              </div>
            </div>
          )}
          {!pending && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setIsFormOpen(!isFormOpen)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0B2545] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#12335c]"
              >
                {isFormOpen ? 'Close form' : 'Paid'} {isFormOpen ? <X size={16} /> : <Check size={16} />}
              </button>
              <p className="text-xs text-slate-400">Have you sent the ₦2,000 activation payment?</p>
            </div>
          )}
          {isFormOpen && !pending && (
            <form onSubmit={onSubmit} className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">
                Sender name
                <input required minLength={2} value={senderName} onChange={(event) => setSenderName(event.target.value)} className="form-control mt-2" placeholder="Name on the transfer" />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Narration
                <input required minLength={3} value={reference} onChange={(event) => setReference(event.target.value)} className="form-control mt-2" placeholder="Payment reference" />
              </label>
              <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                Receipt <span className="font-normal text-slate-400">(JPEG, PNG, WebP or PDF · max 5 MB)</span>
                <ReceiptInput file={receipt} onFile={setReceipt} />
              </label>
              <button disabled={busy || !bank} className="primary-button sm:col-span-2">
                {busy ? 'Submitting receipt…' : 'Submit for review'} <ArrowRight size={16} />
              </button>
            </form>
          )}
        </div>
        {!pending && (
          <div className="relative hidden overflow-hidden bg-[#0B2545] p-7 text-white lg:flex lg:flex-col lg:justify-between">
            <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full border border-white/10" />
            <div className="absolute -bottom-28 -left-20 h-60 w-60 rounded-full bg-[#0B2545] blur-2xl" />
            <div className="relative">
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#F0E3B8]/70">Your Fair Buy journey</p>
              <h3 className="mt-4 max-w-xs text-2xl font-semibold leading-snug tracking-tight">
                Start with one small step. Unlock a lot more.
              </h3>
            </div>
            <div className="relative space-y-4">
              {['Browse trusted essentials', 'Build your token wallet', 'Pay over time, your way'].map((feature, index) => (
                <div key={feature} className="flex items-center gap-3 text-sm text-[#F0E3B8]/90">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-[#F0E3B8]">{index + 1}</span>
                  {feature}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function BankField({ label, value, onCopy }: { label: string; value: string; onCopy: (value: string) => void }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-3">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <p className="mt-1 truncate text-sm font-bold text-slate-800">{value}</p>
      </div>
      {value !== 'Loading…' && (
        <button type="button" onClick={() => void onCopy(value)} aria-label={`Copy ${label}`} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-[#F5EBCC] hover:text-[#A67C00]">
          <Copy size={15} />
        </button>
      )}
    </div>
  )
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  footnote,
  tone,
  compact = false,
}: {
  icon: typeof Wallet
  label: string
  value: string
  footnote: string
  tone: 'green' | 'blue' | 'amber'
  compact?: boolean
}) {
  const tones = {
    green: 'bg-[#F5EBCC] text-[#A67C00]',
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
  }
  return (
    <div className={`min-w-0 rounded-2xl border border-slate-100 bg-white ${compact ? 'p-3' : 'p-5 sm:p-6'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`min-w-0 truncate font-semibold text-slate-500 ${compact ? 'text-[11px]' : 'text-xs'}`}>{label}</p>
        <span className={`grid shrink-0 place-items-center rounded-xl ${tones[tone]} ${compact ? 'h-7 w-7' : 'h-9 w-9'}`}>
          <Icon size={compact ? 14 : 17} />
        </span>
      </div>
      <p className={`font-semibold tracking-tight text-slate-950 ${compact ? 'mt-2 text-lg break-words' : 'mt-4 text-2xl'}`}>{value}</p>
      <p className={`text-slate-400 ${compact ? 'mt-1 text-[10px] leading-4 break-words' : 'mt-1.5 text-xs'}`}>{footnote}</p>
    </div>
  )
}

function HoldPreview({ className = '', children }: { className?: string; children: ReactNode }) {
  const [active, setActive] = useState(false)
  const holdTimerRef = useRef<number | null>(null)
  const longPressRef = useRef(false)
  const suppressClickRef = useRef(false)

  function clearHoldTimer() {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }

  function endHold() {
    clearHoldTimer()
    if (longPressRef.current) suppressClickRef.current = true
    setActive(false)
  }

  useEffect(() => {
    if (!active) return
    window.addEventListener('blur', endHold)
    return () => window.removeEventListener('blur', endHold)
  }, [active])

  useEffect(() => () => clearHoldTimer(), [])

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (!event.isPrimary) return
    clearHoldTimer()
    longPressRef.current = false
    suppressClickRef.current = false
    setActive(true)
    holdTimerRef.current = window.setTimeout(() => {
      longPressRef.current = true
    }, 350)
    try {
      navigator.vibrate?.(10)
    } catch {
      /* vibration is optional */
    }
  }

  function handleClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current) return
    event.preventDefault()
    event.stopPropagation()
    suppressClickRef.current = false
  }

  return (
    <div
      className={`hold-preview ${active ? 'is-active' : ''} ${className}`}
      onPointerDown={handlePointerDown}
      onPointerUp={endHold}
      onPointerCancel={endHold}
      onPointerLeave={endHold}
      onClick={handleClick}
      onContextMenu={(event) => {
        if (active) event.preventDefault()
      }}
      onDragStart={(event) => event.preventDefault()}
    >
      <div className="hold-preview-stage">{children}</div>
      <span className="hold-preview-sheen" aria-hidden="true" />
    </div>
  )
}

function MarketCard({ item, token, onSelect, onAddToCart }: { item: CatalogItem; token: string; onSelect: () => void; onAddToCart: (item: CatalogItem) => void }) {
  const Icon = item.category.toLowerCase().includes('tv') ? Smartphone : Package
  return (
    <article className="transition">
      <button
        type="button"
        onClick={onSelect}
        aria-label={`View details for ${item.brand} ${item.model}`}
        aria-haspopup="dialog"
        className="block w-full cursor-pointer touch-manipulation text-left active:scale-[.98]"
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-neutral-100">
          <HoldPreview className="h-full w-full">
            {item.imageUrl ? (
              <CatalogImage path={item.imageUrl} token={token} alt={`${item.brand} ${item.model}`} className="h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center text-neutral-400">
                <Icon size={34} strokeWidth={1.4} />
              </span>
            )}
          </HoldPreview>
          {!item.inStock && (
            <span className="absolute inset-0 grid place-items-center bg-white/70 text-[10px] font-bold text-neutral-600">Out of stock</span>
          )}
        </div>
        <div className="px-0.5 pt-1.5">
          <div className="flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-[11px] text-neutral-800">{item.brand} {item.model} · {item.inchesOrSize}</p>
            <ChevronRight size={12} className="shrink-0 text-neutral-400" />
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[#A67C00]">{item.inStock ? 'Installment available' : 'Currently unavailable'}</p>
          <p className="mt-1 text-sm font-extrabold leading-tight text-neutral-950"><span className="text-[10px] font-bold">₦</span>{item.priceNgn.toLocaleString('en-NG')}</p>
        </div>
      </button>
      <button
        type="button"
        onClick={() => onAddToCart(item)}
        aria-label={`Add ${item.brand} ${item.model} to cart`}
        className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-neutral-800 px-2 py-1.5 text-[10px] font-bold text-neutral-900 transition hover:bg-neutral-900 hover:text-white"
      >
        <ShoppingCart size={12} />
        <Plus size={12} />
        Add to cart
      </button>
    </article>
  )
}

function InstallmentCard({ plan, claimStatus, onRemit, onOpen, compact = false }: { plan: InstallmentPlan; claimStatus?: ItemClaim['status']; onRemit: () => void; onOpen: () => void; compact?: boolean }) {
  const percent = Math.min(100, Math.round((plan.amountRemittedNgn / plan.totalPriceNgn) * 100))
  const pending = plan.remittances
    .filter((entry) => entry.status === 'PENDING')
    .reduce((sum, entry) => sum + entry.amountNgn, 0)
  const nextPayment = plan.frequency === 'WEEKLY' && plan.totalPeriods === 52
    ? fiftyTwoWeekPaymentAmount(plan.totalPriceNgn, plan.periodsPaid)
    : Math.min(plan.amountPerPeriodNgn, plan.totalPriceNgn - plan.amountRemittedNgn - pending)
  return (
    <article
      onClick={onOpen}
      title="Tap for full breakdown"
      className={`min-w-0 cursor-pointer border border-slate-100 bg-white transition hover:border-[#C9A227] hover:shadow-md ${compact ? 'rounded-xl p-3' : 'rounded-2xl p-5 sm:p-6'}`}
    >
      <div className={`flex items-start justify-between ${compact ? 'flex-wrap gap-2' : 'gap-3'}`}>
        <div className={compact ? 'flex min-w-0 items-center gap-2' : 'flex items-center gap-3'}>
          <span className={`grid shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00] ${compact ? 'h-8 w-8' : 'h-11 w-11'}`}>
            <Package size={compact ? 16 : 20} />
          </span>
          <div className="min-w-0">
            <h3 className={`break-words font-bold text-slate-900 ${compact ? 'text-xs' : 'text-sm'}`}>{plan.item ? `${plan.item.brand} ${plan.item.model}` : 'Installment plan'}</h3>
            <p className={`text-slate-400 ${compact ? 'mt-0.5 text-[10px]' : 'mt-1 text-xs'}`}>{plan.item ? `${plan.item.category} · ` : ''}{plan.frequency.toLowerCase()} plan</p>
          </div>
        </div>
        <span className={`shrink-0 rounded-full font-bold ${compact ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[10px]'} ${plan.status === 'ACTIVE' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-slate-100 text-slate-500'}`}>
          {plan.status === 'ACTIVE' ? 'In progress' : 'Completed'}
        </span>
        {plan.status === 'COMPLETED' && claimStatus && (
          <span className={`shrink-0 rounded-full font-bold ${compact ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[10px]'} ${
            claimStatus === 'CLAIMED' ? 'bg-emerald-50 text-emerald-700'
              : claimStatus === 'CLAIM_REQUESTED' ? 'bg-amber-50 text-amber-700'
              : claimStatus === 'REJECTED' ? 'bg-rose-50 text-rose-700'
              : 'bg-slate-100 text-slate-500'}`}>
            {claimStatus === 'CLAIMED' ? 'Claimed'
              : claimStatus === 'CLAIM_REQUESTED' ? 'Claim requested'
              : claimStatus === 'REJECTED' ? 'Claim rejected'
              : 'Unclaimed'}
          </span>
        )}
      </div>
      <div className={compact ? 'mt-3' : 'mt-6'}>
        <div className={`mb-2 flex items-center justify-between gap-2 ${compact ? 'text-[10px]' : 'text-xs'}`}>
          <span className="min-w-0 break-words font-semibold text-slate-700">{formatNaira(plan.amountRemittedNgn)} <span className="font-normal text-slate-400">remitted</span></span>
          <span className="shrink-0 text-slate-500">{percent}%</span>
        </div>
        <div className={`${compact ? 'h-1.5' : 'h-2'} overflow-hidden rounded-full bg-slate-100`}>
          <div className="h-full rounded-full bg-[#0B2545] transition-all" style={{ width: `${percent}%` }} />
        </div>
        <div className={`mt-2 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400`}>
          <span>of {formatNaira(plan.totalPriceNgn)}</span>
          <span>{Math.max(0, plan.totalPeriods - plan.periodsPaid)} {plan.frequency === 'DAILY' ? 'days' : plan.frequency === 'WEEKLY' ? 'weeks' : 'months'} remaining</span>
        </div>
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 ${compact ? 'mt-3 pt-3' : 'mt-5 gap-3 pt-4'}`}>
        <div className="min-w-0">
          <p className="text-[10px] text-slate-400">Next remittance</p>
          <p className={`mt-0.5 font-bold text-slate-800 ${compact ? 'break-words text-xs' : 'text-sm'}`}>
            {plan.status === 'ACTIVE' ? (pending ? 'Under review' : formatNaira(nextPayment)) : 'All paid'}
          </p>
        </div>
        {plan.status === 'ACTIVE' && (
          pending ? (
            <span className={`inline-flex items-center gap-1.5 rounded-lg bg-amber-50 font-semibold text-amber-700 ${compact ? 'px-2 py-1.5 text-[10px]' : 'px-3 py-2 text-xs'}`}>
              <Clock3 size={compact ? 11 : 13} /> Receipt pending
            </span>
          ) : (
            <button
              onClick={(event) => {
                event.stopPropagation()
                onRemit()
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg bg-[#0B2545] font-bold text-white transition hover:bg-[#12335c] ${compact ? 'px-2.5 py-1.5 text-[10px]' : 'px-3.5 py-2.5 text-xs'}`}
            >
              Log payment <ArrowRight size={compact ? 12 : 14} />
            </button>
          )
        )}
      </div>
    </article>
  )
}

function RemittanceHistory({ plans }: { plans: InstallmentPlan[] }) {
  const remittances = plans
    .flatMap((plan) =>
      plan.remittances.map((remittance) => ({
        ...remittance,
        item: plan.item ? `${plan.item.brand} ${plan.item.model}` : 'Installment plan',
      })),
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  if (!remittances.length) return null
  return (
    <div className="mt-7">
      <h3 className="mb-3 text-sm font-semibold text-slate-800">Remittance history</h3>
      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
        {remittances.map((entry, index) => (
          <div key={entry.id} className={`flex items-center gap-3 px-4 py-3.5 sm:px-5 ${index ? 'border-t border-slate-100' : ''}`}>
            <span className={`grid h-9 w-9 place-items-center rounded-xl ${entry.status === 'CONFIRMED' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-amber-50 text-amber-600'}`}>
              {entry.status === 'CONFIRMED' ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-800">{entry.item}</p>
              <p className="mt-1 text-[10px] text-slate-400">{formatDate(entry.createdAt)}</p>
            </div>
            <span className="text-right">
              <span className="block text-xs font-bold text-slate-800">{formatNaira(entry.amountNgn)}</span>
              <span className={`text-[10px] ${entry.status === 'CONFIRMED' ? 'text-[#A67C00]' : 'text-amber-600'}`}>{entry.status === 'CONFIRMED' ? 'Confirmed' : 'Under review'}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  onAction,
  compact = false,
}: {
  icon: typeof Wallet
  title: string
  text: string
  action?: string
  onAction?: () => void
  compact?: boolean
}) {
  return (
    <div className={`min-w-0 rounded-2xl border border-dashed border-slate-200 bg-white text-center ${compact ? 'px-3 py-6' : 'px-6 py-10'}`}>
      <span className={`mx-auto grid place-items-center rounded-2xl bg-[#F5EBCC] text-[#A67C00] ${compact ? 'h-9 w-9' : 'h-12 w-12'}`}>
        <Icon size={compact ? 17 : 21} />
      </span>
      <h3 className={`font-bold text-slate-800 ${compact ? 'mt-3 text-xs' : 'mt-4 text-sm'}`}>{title}</h3>
      <p className={`mx-auto max-w-sm text-slate-500 ${compact ? 'mt-1 break-words text-[10px] leading-4' : 'mt-1.5 text-xs leading-5'}`}>{text}</p>
      {action && onAction && (
        <button onClick={onAction} className={`inline-flex items-center gap-1 font-bold text-[#A67C00] ${compact ? 'mt-3 text-[10px]' : 'mt-4 text-xs'}`}>
          {action} <ArrowRight size={compact ? 12 : 14} />
        </button>
      )}
    </div>
  )
}

function ProductPreviewLoading({
  item,
  token,
  onCancel,
}: {
  item: CatalogItem
  token: string
  onCancel: () => void
}) {
  useBodyScrollLock(true)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Loading details for ${item.brand} ${item.model}`}
      onClick={onCancel}
      className="overlay-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]"
    >
      <section
        onClick={(event) => event.stopPropagation()}
        className="overlay-panel max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-7"
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">Preparing product…</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel loading product details"
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            <X size={19} />
          </button>
        </div>
        <div className="mb-5 aspect-[4/3] overflow-hidden rounded-xl bg-slate-50">
          {item.imageUrl ? (
            <CatalogImage
              path={item.imageUrl}
              token={token}
              alt={`${item.brand} ${item.model}`}
              className="h-full w-full object-contain"
              loadingSkeleton
            />
          ) : (
            <div className="h-full w-full animate-pulse bg-slate-200/70 motion-reduce:animate-none" />
          )}
        </div>
        <OverlaySkeleton rows={4} />
      </section>
    </div>
  )
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useBodyScrollLock(true)
  return (
    <div onClick={onClose} className="overlay-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]">
      <section onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" className="overlay-panel max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">{title}</h2>
          <button onClick={onClose} aria-label="Close dialog" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800">
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
