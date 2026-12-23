import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Bell,
  Check,
  Send,
  Clock3,
  Eye,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Search,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  ShoppingBag,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { AuthenticatedImage } from '../components/AuthenticatedImage'
import CatalogImage from '../components/CatalogImage'
import SpecialAccountAdminSection from '../components/SpecialAccountAdminSection'
import { InstallAppButton } from '../components/InstallAppButton'
import PasswordInput from '../components/PasswordInput'
import { api, formatDate, formatNaira, safeDate } from '../lib/api'
import { uploadCloudinaryImage } from '../lib/cloudinary'
import {
  DEFAULT_CHRISTMAS_MARQUEE,
  loadChristmasMarqueeConfig,
  saveChristmasMarqueeConfig,
  type ChristmasMarqueeConfig,
} from '../lib/supabaseSettings'
import type {
  ActivationPayment,
  AppNotification,
  BankDetails,
  CatalogItem,
  CustomerProfile,
  InstallmentPlan,
  MonthlyPayment,
  PlanRequest,
  Remittance,
  ItemClaim,
  TokenPayment,
  User,
  WithdrawalRequest,
} from '../lib/types'

interface AdminDashboardProps {
  token: string
  onLogout: () => void
}

type AdminTab = 'Overview' | 'Activations' | 'Plan Requests' | 'Monthly Remittance' | 'Withdrawal Requests' | 'Token Payments' | 'Catalog' | 'Installments' | 'Special Account' | 'Users' | 'Messages' | 'Settings'

interface AdminPayment extends ActivationPayment {
  fullName: string
  email: string
}

interface AdminTokenPayment extends TokenPayment {
  fullName: string
  email: string
}

interface AdminUser extends User {
  customerProfile: CustomerProfile | null
  serialNumber: number
  hasInstallmentPlan: boolean
}

interface AdminPlanRow {
  plan: InstallmentPlan
  item: CatalogItem | null
  fullName: string
  email: string
}

interface AdminRemittanceRow {
  remittance: Remittance
  userId: string
  fullName: string
  model: string
}

interface AdminMonthlyPayment extends MonthlyPayment {
  fullName: string
  email: string
  customerProfile: CustomerProfile | null
}

interface AdminWithdrawal {
  request: WithdrawalRequest
  fullName: string
  email: string
  role: User['role']
  commissionBalanceNgn: number
  customerProfile: CustomerProfile | null
}

interface AdminItemClaimRow {
  claim: ItemClaim
  fullName: string
  email: string
  item: CatalogItem | null
}

interface AdminPlanRequest {
  request: Omit<PlanRequest, 'item'>
  item: CatalogItem | null
  fullName: string
  email: string
  agentMarketerCode: string | null
}

interface Overview {
  totalUsers: number
  pendingUsers: number
  approvedUsers: number
  pendingPayments: number
  pendingTokenPayments: number
  activePlans: number
  pendingRemittances: number
}

interface CatalogDraft {
  category: string
  brand: string
  model: string
  inchesOrSize: string
  condition: string
  priceNgn: string
  specs: string
  color: string
  description: string
  sizeOptions: string
  imageUrl: string | null
  inStock: boolean
}

const categorySuggestions = [
  'Television', 'Refrigerator', 'Freezer', 'Fan', 'Air Conditioner',
  'Generator', 'Washing Machine', 'Microwave', 'Gas Cooker', 'Sofa', 'Bed',
]

const brandSuggestions: { match: string[]; brands: string[] }[] = [
  { match: ['tv', 'television'], brands: ['Hisense', 'LG', 'Samsung', 'Sony', 'TCL', 'Panasonic', 'Skyrun', 'Polystar', 'Bruhm', 'Sharp'] },
  { match: ['fridge', 'refrigerator', 'freezer'], brands: ['Haier Thermocool', 'Hisense', 'LG', 'Samsung', 'Nasco', 'Bruhm', 'Polystar', 'Skyrun', 'Bosch', 'Scanfrost'] },
  { match: ['fan'], brands: ['Canon', 'Century', 'Saisho', 'Qasa', 'Ox', 'Binatone', 'Nexus', 'Scanfrost', 'Polystar'] },
  { match: ['generator'], brands: ['Firman', 'Elepaq', 'Sumec', 'Tiger', 'Mikano', 'Senwei', 'Man Max', 'Maxi'] },
  { match: ['air condition', 'ac '], brands: ['Hisense', 'LG', 'Samsung', 'Panasonic', 'Haier Thermocool', 'TCL', 'Skyrun', 'Nasco'] },
  { match: ['washing'], brands: ['LG', 'Samsung', 'Hisense', 'Haier Thermocool', 'Panasonic', 'Nasco', 'Scanfrost'] },
  { match: ['microwave'], brands: ['Binatone', 'Saisho', 'Scanfrost', 'Nexus', 'Kenwood', 'Century'] },
  { match: ['cooker', 'gas'], brands: ['Binatone', 'Nexus', 'Scanfrost', 'Haier Thermocool', 'Saisho', 'Century'] },
  { match: ['sofa', 'bed', 'furniture'], brands: ['Local Furniture Works', 'Imported Premium', 'Rest Point', 'Mouka'] },
]

const sizeSuggestions: { match: string[]; sizes: string[] }[] = [
  { match: ['tv', 'television'], sizes: ['32 inch', '43 inch', '50 inch', '55 inch', '65 inch', '75 inch'] },
  { match: ['fan'], sizes: ['16 inch', '18 inch', '20 inch', '26 inch', 'Rechargeable 12 inch'] },
  { match: ['fridge', 'refrigerator', 'freezer'], sizes: ['100L', '150L', '200L', '250L', '350L', 'Double door'] },
  { match: ['air condition'], sizes: ['1HP', '1.5HP', '2HP', '2.5HP'] },
  { match: ['generator'], sizes: ['2.5KVA', '3.5KVA', '5KVA', '7.5KVA', '10KVA'] },
  { match: ['washing'], sizes: ['6KG', '7KG', '8KG', '10KG'] },
]

function brandsForCategory(category: string): string[] {
  const lower = category.toLowerCase()
  const matched = brandSuggestions
    .filter((entry) => entry.match.some((needle) => lower.includes(needle)))
    .flatMap((entry) => entry.brands)
  if (matched.length) return matched
  return [...new Set(brandSuggestions.flatMap((entry) => entry.brands))].sort()
}

function sizesForCategory(category: string): string[] {
  const lower = category.toLowerCase()
  return sizeSuggestions
    .filter((entry) => entry.match.some((needle) => lower.includes(needle)))
    .flatMap((entry) => entry.sizes)
}

const blankCatalog: CatalogDraft = {
  category: '',
  brand: '',
  model: '',
  inchesOrSize: '',
  condition: 'NEW',
  priceNgn: '',
  specs: '',
  color: '',
  description: '',
  sizeOptions: '',
  imageUrl: null,
  inStock: true,
}

function normalizeCatalogPriceInput(value: string): string {
  const cleaned = value.trim().replace(/^(?:₦|NGN|N)\s*/i, '').replace(/[\s,]/g, '')
  if (!cleaned) return ''
  const parsed = Number(cleaned)
  if (!Number.isFinite(parsed)) return ''
  const rounded = Math.round(parsed)
  return rounded > 0 ? String(rounded) : ''
}

function catalogText(value: unknown, fallback = '—'): string {
  if (typeof value === 'string') return value || fallback
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return fallback
}

function catalogAmount(value: unknown): string {
  if (typeof value !== 'number' && typeof value !== 'string') return '—'
  if (typeof value === 'string' && !value.trim()) return '—'
  const amount = Number(value)
  return Number.isFinite(amount) ? formatNaira(amount) : '—'
}

function catalogDate(value: unknown): string {
  return typeof value === 'string' && value ? formatDate(value) : '—'
}

const sections: { name: AdminTab; icon: typeof LayoutDashboard }[] = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Special Account', icon: KeyRound },
  { name: 'Activations', icon: ShieldCheck },
  { name: 'Plan Requests', icon: ShoppingBag },
  { name: 'Monthly Remittance', icon: Banknote },
  { name: 'Withdrawal Requests', icon: Banknote },
  { name: 'Token Payments', icon: Banknote },
  { name: 'Catalog', icon: ShoppingBag },
  { name: 'Installments', icon: Banknote },
  { name: 'Users', icon: Users },
  { name: 'Messages', icon: Bell },
  { name: 'Settings', icon: Settings },
]

function failedRequestMessage<T>(endpoint: string, result: PromiseSettledResult<T>): string | null {
  if (result.status === 'fulfilled') return null
  const reason = result.reason
  return `${endpoint}: ${reason instanceof Error ? reason.message : 'Request failed.'}`
}

export default function AdminDashboard({ token, onLogout }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('Overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [payments, setPayments] = useState<AdminPayment[]>([])
  const [monthlyPayments, setMonthlyPayments] = useState<AdminMonthlyPayment[]>([])
  const [planRequests, setPlanRequests] = useState<AdminPlanRequest[]>([])
  const [withdrawals, setWithdrawals] = useState<AdminWithdrawal[]>([])
  const [tokenPayments, setTokenPayments] = useState<AdminTokenPayment[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [usersLoaded, setUsersLoaded] = useState(false)
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [plans, setPlans] = useState<AdminPlanRow[]>([])
  const [remittances, setRemittances] = useState<AdminRemittanceRow[]>([])
  const [itemClaims, setItemClaims] = useState<AdminItemClaimRow[]>([])
  const [receiptViewer, setReceiptViewer] = useState<{ path: string; title: string } | null>(null)
  const [terms, setTerms] = useState('')
  const [termsEditorOpen, setTermsEditorOpen] = useState(false)
  const [bank, setBank] = useState<BankDetails>({
    bankName: '',
    accountName: '',
    accountNumber: '',
  })
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [catalogDraft, setCatalogDraft] = useState<CatalogDraft>(blankCatalog)
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogImagePreview, setCatalogImagePreview] = useState('')
  const [catalogImageUploading, setCatalogImageUploading] = useState(false)
  const [catalogImageError, setCatalogImageError] = useState('')
  const [catalogFormOpen, setCatalogFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<string | null>(null)
  const [selectedCatalogItem, setSelectedCatalogItem] = useState<CatalogItem | null>(null)
  const [selectedPayment, setSelectedPayment] = useState<AdminPayment | null>(null)
  const [selectedMonthlyPayment, setSelectedMonthlyPayment] = useState<AdminMonthlyPayment | null>(null)
  const [selectedPlanRequest, setSelectedPlanRequest] = useState<AdminPlanRequest | null>(null)
  const [selectedTokenPayment, setSelectedTokenPayment] = useState<AdminTokenPayment | null>(null)
  const [selectedMember, setSelectedMember] = useState<AdminUser | null>(null)
  const [activationFilter, setActivationFilter] = useState<ActivationPayment['status']>('PENDING')
  const [memberSearch, setMemberSearch] = useState('')
  const [userDrafts, setUserDrafts] = useState<Record<string, { tokenBalance: string; role: User['role']; activationStatus: User['activationStatus'] }>>({})
  const [busy, setBusy] = useState(false)
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [marqueeConfig, setMarqueeConfig] = useState<ChristmasMarqueeConfig>({ ...DEFAULT_CHRISTMAS_MARQUEE })
  const [marqueeLoaded, setMarqueeLoaded] = useState(false)
  const [marqueeBusy, setMarqueeBusy] = useState(false)
  const [marqueeFeedback, setMarqueeFeedback] = useState('')
  const [marqueeFeedbackType, setMarqueeFeedbackType] = useState<'success' | 'error' | null>(null)
  const [sentMessages, setSentMessages] = useState<AppNotification[]>([])
  const [messageTitle, setMessageTitle] = useState('')
  const [messageBody, setMessageBody] = useState('')
  const [messageBusy, setMessageBusy] = useState(false)
  const [messageError, setMessageError] = useState('')
  const [loadTick, setLoadTick] = useState(0)

  const normalizedCatalogSearch = catalogSearch.trim().toLowerCase()
  const filteredCatalog = normalizedCatalogSearch
    ? catalog.filter((item) =>
      [
        `${item.brand} ${item.model}`,
        item.brand,
        item.model,
        item.category,
        item.description ?? '',
      ].some((value) => value.toLowerCase().includes(normalizedCatalogSearch)),
    )
    : catalog

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [
          statsResult,
          pendingActivationResult,
          approvedActivationResult,
          rejectedActivationResult,
          monthlyResult,
          withdrawalResult,
          planRequestResult,
          tokenPaymentResult,
          userResult,
          catalogResult,
          installmentResult,
          settingsResult,
          itemClaimResult,
        ] = await Promise.allSettled([
            api<Overview>('/admin/overview', token),
            api<{ payments: { payment: ActivationPayment; fullName: string; email: string }[] }>('/admin/activations?status=PENDING', token),
            api<{ payments: { payment: ActivationPayment; fullName: string; email: string }[] }>('/admin/activations?status=APPROVED', token),
            api<{ payments: { payment: ActivationPayment; fullName: string; email: string }[] }>('/admin/activations?status=REJECTED', token),
            api<{ payments: { payment: MonthlyPayment; fullName: string; email: string; customerProfile: CustomerProfile | null }[] }>('/admin/monthly-payments', token),
            api<{ requests: AdminWithdrawal[] }>('/admin/withdrawals', token),
            api<{ requests: AdminPlanRequest[] }>('/admin/plan-requests', token),
            api<{ payments: { payment: TokenPayment; fullName: string; email: string }[] }>('/admin/token-purchases', token),
            api<{ users: AdminUser[] }>('/admin/users', token, { cache: 'no-store' }),
            api<{ items: CatalogItem[] }>('/catalog', undefined, { cache: 'no-store' }),
            api<{ plans: AdminPlanRow[]; remittances: AdminRemittanceRow[] }>('/admin/installments', token),
            api<{ terms: string; bank: BankDetails | null }>('/admin/settings', token),
            api<{ claims: AdminItemClaimRow[] }>('/admin/item-claims', token),
          ])
        if (!active) return
        const failedRequests = [
          failedRequestMessage('/admin/overview', statsResult),
          failedRequestMessage('/admin/activations?status=PENDING', pendingActivationResult),
          failedRequestMessage('/admin/activations?status=APPROVED', approvedActivationResult),
          failedRequestMessage('/admin/activations?status=REJECTED', rejectedActivationResult),
          failedRequestMessage('/admin/monthly-payments', monthlyResult),
          failedRequestMessage('/admin/withdrawals', withdrawalResult),
          failedRequestMessage('/admin/plan-requests', planRequestResult),
          failedRequestMessage('/admin/token-purchases', tokenPaymentResult),
          failedRequestMessage('/admin/users', userResult),
          failedRequestMessage('/catalog', catalogResult),
          failedRequestMessage('/admin/installments', installmentResult),
          failedRequestMessage('/admin/settings', settingsResult),
          failedRequestMessage('/admin/item-claims', itemClaimResult),
        ].filter((message): message is string => message !== null)
        if (statsResult.status === 'fulfilled') setOverview(statsResult.value)
        const activationResults = [
          pendingActivationResult,
          approvedActivationResult,
          rejectedActivationResult,
        ]
        if (activationResults.some((result) => result.status === 'fulfilled')) {
          const activationStatuses: ActivationPayment['status'][] = ['PENDING', 'APPROVED', 'REJECTED']
          const failedStatuses = new Set(activationResults.flatMap((result, index) =>
            result.status === 'rejected' ? [activationStatuses[index]] : [],
          ))
          setPayments((current) => [
            ...current.filter((payment) => failedStatuses.has(payment.status)),
            ...activationResults
              .flatMap((result) => result.status === 'fulfilled' ? result.value.payments : [])
              .map((row) => ({ ...row.payment, fullName: row.fullName, email: row.email })),
          ])
        }
        if (monthlyResult.status === 'fulfilled') setMonthlyPayments(monthlyResult.value.payments.map((row) => ({
          ...row.payment,
          fullName: row.fullName,
          email: row.email,
          customerProfile: row.customerProfile,
        })))
        if (withdrawalResult.status === 'fulfilled') setWithdrawals(withdrawalResult.value.requests)
        if (planRequestResult.status === 'fulfilled') setPlanRequests(planRequestResult.value.requests)
        if (tokenPaymentResult.status === 'fulfilled') {
          setTokenPayments(tokenPaymentResult.value.payments.map((row) => ({ ...row.payment, fullName: row.fullName, email: row.email })))
        }
        if (userResult.status === 'fulfilled') {
          setUsers(userResult.value.users)
          setUsersLoaded(true)
          setUserDrafts(Object.fromEntries(userResult.value.users.map((user) => [user.id, {
            tokenBalance: String(user.tokenBalance),
            role: user.role,
            activationStatus: user.activationStatus,
          }])))
        }
        if (catalogResult.status === 'fulfilled') setCatalog(catalogResult.value.items)
        if (installmentResult.status === 'fulfilled') {
          setPlans(Array.isArray(installmentResult.value.plans) ? installmentResult.value.plans : [])
          setRemittances(installmentResult.value.remittances)
        }
        if (settingsResult.status === 'fulfilled') {
          setTerms(settingsResult.value.terms)
          if (settingsResult.value.bank) setBank(settingsResult.value.bank)
        }
        if (itemClaimResult.status === 'fulfilled') setItemClaims(itemClaimResult.value.claims)
        setLoadError(failedRequests.length
          ? `Some admin data could not be loaded: ${failedRequests.join(' ')}`
          : '')
      } catch (issue) {
        if (active) setLoadError(issue instanceof Error ? issue.message : 'The admin dashboard could not be loaded.')
      }
    }
    void load()
    const interval = setInterval(() => void load(), 15000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [token, loadTick])

  function retryLoad() {
    setError('')
    setLoadError('')
    setLoadTick((tick) => tick + 1)
  }

  useEffect(() => {
    let active = true
    api<{ notifications: AppNotification[] }>('/admin/notifications', token)
      .then((data) => {
        if (active) setSentMessages(data.notifications)
      })
      .catch(() => {
        /* the Messages tab simply starts empty when history cannot load */
      })
    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    let active = true
    loadChristmasMarqueeConfig().then((config) => {
      if (active) {
        setMarqueeConfig(config)
        setMarqueeLoaded(true)
      }
    }).catch((issue) => {
      if (active) {
        setMarqueeFeedback(issue instanceof Error ? issue.message : 'Banner settings could not be loaded.')
        setMarqueeFeedbackType('error')
      }
    })
    return () => {
      active = false
    }
  }, [])

  function showError(issue: unknown) {
    setError(issue instanceof Error ? issue.message : 'The requested change could not be saved.')
    setNotice('')
  }

  function showNotice(message: string) {
    setNotice(message)
    setError('')
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      showError(new Error('The new passwords do not match.'))
      return
    }
    setBusy(true)
    setError('')
    try {
      await api('/auth/change-password', token, {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      showNotice('Your password has been changed. Use it the next time you sign in.')
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewActivation(payment: AdminPayment, decision: 'APPROVED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/activations/${payment.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setPayments((current) =>
        current.map((entry) =>
          entry.id === payment.id
            ? { ...entry, status: decision, reviewedAt: new Date().toISOString() }
            : entry,
        ),
      )
      setSelectedPayment(null)
      setUsers((current) =>
        current.map((user) =>
          user.id === payment.userId
            ? { ...user, activationStatus: decision === 'APPROVED' ? 'APPROVED' : 'UNPAID' }
            : user,
        ),
      )
      setOverview((current) => current ? {
        ...current,
        pendingPayments: Math.max(0, current.pendingPayments - 1),
        pendingUsers: Math.max(0, current.pendingUsers - 1),
        approvedUsers: decision === 'APPROVED' ? current.approvedUsers + 1 : current.approvedUsers,
      } : current)
      showNotice(`Activation receipt ${decision === 'APPROVED' ? 'approved' : 'rejected'}.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewMonthlyPayment(payment: AdminMonthlyPayment, decision: 'APPROVED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/monthly-payments/${payment.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setMonthlyPayments((current) => current.map((entry) =>
        entry.id === payment.id
          ? { ...entry, status: decision, reviewedAt: new Date().toISOString() }
          : entry,
      ))
      setSelectedMonthlyPayment(null)
      showNotice(decision === 'APPROVED'
        ? `${payment.fullName}’s monthly payment was approved and account access restored.`
        : `${payment.fullName}’s monthly payment was rejected.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewItemClaim(row: AdminItemClaimRow, status: 'CLAIMED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/item-claims/${row.claim.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setItemClaims((current) => current.map((entry) =>
        entry.claim.id === row.claim.id
          ? { ...entry, claim: { ...entry.claim, status, reviewedAt: new Date().toISOString() } }
          : entry,
      ))
      showNotice(status === 'CLAIMED'
        ? `Item marked collected for ${row.fullName}.`
        : `Item claim from ${row.fullName} was rejected.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewPlanRequest(entry: AdminPlanRequest, decision: 'APPROVED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/plan-requests/${entry.request.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setPlanRequests((current) => current.map((row) =>
        row.request.id === entry.request.id
          ? { ...row, request: { ...row.request, status: decision, reviewedAt: new Date().toISOString() } }
          : row,
      ))
      if (decision === 'APPROVED') {
        const updated = await api<{ plans: AdminPlanRow[]; remittances: AdminRemittanceRow[] }>('/admin/installments', token)
        setPlans(updated.plans)
        setRemittances(updated.remittances)
      }
      setSelectedPlanRequest(null)
      showNotice(decision === 'APPROVED'
        ? `Plan funded for ${entry.fullName}; the first remittance credit and 2% commission on principal paid were recorded.`
        : `Plan request from ${entry.fullName} was rejected.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewWithdrawal(entry: AdminWithdrawal, decision: 'RELEASED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/withdrawals/${entry.request.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setWithdrawals((current) => current.map((row) =>
        row.request.id === entry.request.id
          ? {
              ...row,
              request: { ...row.request, status: decision },
              commissionBalanceNgn: decision === 'RELEASED' && row.role === 'AGENT'
                ? row.commissionBalanceNgn - row.request.amountNgn
                : row.commissionBalanceNgn,
            }
          : row,
      ))
      if (decision === 'RELEASED' && entry.role === 'AGENT') {
        setUsers((current) => current.map((user) => user.id === entry.request.userId
          ? { ...user, commissionBalanceNgn: (user.commissionBalanceNgn ?? 0) - entry.request.amountNgn }
          : user))
      }
      showNotice(`${entry.request.type === 'SPECIAL_ACCOUNT' ? 'Special Account' : entry.request.type} withdrawal for ${entry.fullName} ${decision === 'RELEASED' ? 'approved and balance deducted' : 'rejected'}.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function reviewTokenPayment(payment: AdminTokenPayment, decision: 'APPROVED' | 'REJECTED') {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ payment: TokenPayment; user: User }>(`/admin/token-purchases/${payment.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      })
      setTokenPayments((current) =>
        current.map((entry) => entry.id === payment.id
          ? { ...entry, ...result.payment }
          : entry),
      )
      if (decision === 'APPROVED') {
        setUsers((current) => current.map((user) => user.id === result.user.id
          ? { ...user, tokenBalance: result.user.tokenBalance }
          : user))
        setSelectedMember((current) => current?.id === result.user.id
          ? { ...current, tokenBalance: result.user.tokenBalance }
          : current)
      }
      setSelectedTokenPayment(null)
      setOverview((current) => current ? {
        ...current,
        pendingTokenPayments: Math.max(0, current.pendingTokenPayments - 1),
      } : current)
      showNotice(decision === 'APPROVED'
        ? `${payment.tokensPurchased} tokens credited to ${payment.fullName} after payment confirmation.`
        : `Token payment from ${payment.fullName} rejected; no tokens were added.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  function editCatalog(item?: CatalogItem) {
    setCatalogImagePreview('')
    setCatalogImageError('')
    setCatalogFormOpen(true)
    if (item) {
      setEditingItem(item.id)
      setCatalogDraft({
        category: item.category,
        brand: item.brand,
        model: item.model,
        inchesOrSize: item.inchesOrSize,
        condition: item.condition,
        priceNgn: String(item.priceNgn),
        specs: item.specs,
        color: item.color ?? '',
        description: item.description ?? '',
        sizeOptions: item.sizeOptions.join(', '),
        inStock: item.inStock,
        imageUrl: item.imageUrl,
      })
    } else {
      setEditingItem(null)
      setCatalogDraft(blankCatalog)
    }
  }

  function closeCatalogForm() {
    if (catalogImageUploading) return
    setCatalogFormOpen(false)
    setEditingItem(null)
    setCatalogDraft(blankCatalog)
    setCatalogImagePreview('')
    setCatalogImageError('')
  }

  async function uploadCatalogImage(file: File) {
    setCatalogImageError('')
    setCatalogImageUploading(true)
    const preview = URL.createObjectURL(file)
    setCatalogImagePreview(preview)
    try {
      const imageUrl = await uploadCloudinaryImage(file, token, 'catalog')
      setCatalogDraft((current) => ({ ...current, imageUrl }))
      setCatalogImagePreview(imageUrl)
    } catch (issue) {
      setCatalogImageError(issue instanceof Error ? issue.message : 'Product image upload failed.')
      setCatalogImagePreview('')
    } finally {
      URL.revokeObjectURL(preview)
      setCatalogImageUploading(false)
    }
  }

  async function saveCatalog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (catalogImageUploading) return
    setBusy(true)
    setError('')
    const body = new FormData()
    body.set('category', catalogDraft.category.trim())
    body.set('brand', catalogDraft.brand.trim())
    body.set('model', catalogDraft.model.trim())
    body.set('inchesOrSize', catalogDraft.inchesOrSize.trim())
    body.set('condition', catalogDraft.condition.trim())
    body.set('priceNgn', normalizeCatalogPriceInput(catalogDraft.priceNgn))
    body.set('specs', catalogDraft.specs.trim())
    body.set('color', catalogDraft.color.trim())
    body.set('description', catalogDraft.description.trim())
    body.set('sizeOptions', catalogDraft.sizeOptions.trim())
    body.set('inStock', String(catalogDraft.inStock))
    const imageUrl = catalogDraft.imageUrl?.trim()
    if (imageUrl) body.set('imageUrl', imageUrl)
    try {
      const result = await api<{ item?: CatalogItem }>(
        editingItem ? `/admin/catalog/${editingItem}` : '/admin/catalog',
        token,
        { method: editingItem ? 'PATCH' : 'POST', body },
      )
      if (!result.item) throw new Error('The catalog change was not saved. Please try again.')
      const savedItem: CatalogItem = result.item
      setCatalog((current) =>
        editingItem
          ? current.map((item) => item.id === editingItem ? savedItem : item)
          : [savedItem, ...current],
      )
      setCatalogDraft(blankCatalog)
      setCatalogImagePreview('')
      setCatalogImageError('')
      setEditingItem(null)
      setCatalogFormOpen(false)
      showNotice(editingItem ? 'Catalog item updated.' : 'Catalog item added.')
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function deleteCatalog(item: CatalogItem) {
    setBusy(true)
    setError('')
    try {
      const response = await api<{ item?: CatalogItem | null }>(`/admin/catalog/${item.id}`, token, { method: 'DELETE' })
      const updatedItem = response.item ?? null
      setCatalog((current) =>
        updatedItem
          ? current.map((entry) => entry.id === item.id ? updatedItem : entry)
          : current.filter((entry) => entry.id !== item.id),
      )
      if (selectedCatalogItem?.id === item.id) setSelectedCatalogItem(null)
      showNotice(updatedItem ? 'Item has been marked out of stock.' : 'Catalog item removed.')
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function saveUser(user: AdminUser) {
    const draft = userDrafts[user.id]
    if (!draft || !/^\d+$/.test(draft.tokenBalance)) {
      setError('Token balance must be a whole number greater than or equal to zero.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await api<{ user: User }>(`/admin/users/${user.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          tokenBalance: Number(draft.tokenBalance),
          role: draft.role,
          activationStatus: draft.activationStatus,
        }),
      })
      setUsers((current) => current.map((entry) => entry.id === user.id ? { ...entry, ...result.user } : entry))
      setSelectedMember((current) => current?.id === user.id ? { ...current, ...result.user } : current)
      showNotice(`${user.fullName}’s account was updated.`)
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function deleteUser(user: AdminUser) {
    const confirmed = window.confirm(
      `Permanently delete ${user.fullName} (${user.email})? This also deletes their account data and cannot be undone.`,
    )
    if (!confirmed) return
    setDeletingUserId(user.id)
    setError('')
    try {
      const result = await api<{ deleted: boolean; authUserDeleted?: boolean }>(
        `/admin/users/${user.id}`,
        token,
        { method: 'DELETE' },
      )
      setUsers((current) => current.filter((entry) => entry.id !== user.id))
      setUserDrafts((current) => {
        const remaining = { ...current }
        delete remaining[user.id]
        return remaining
      })
      setSelectedMember((current) => current?.id === user.id ? null : current)
      showNotice(result.authUserDeleted === false
        ? `${user.fullName}’s account was deleted. No matching Supabase Auth identity existed.`
        : `${user.fullName}’s account was permanently deleted.`)
      setLoadTick((tick) => tick + 1)
    } catch (issue) {
      showError(issue)
    } finally {
      setDeletingUserId(null)
    }
  }

  function unitFor(userId: string, model: string): number {
    const row = plans.find(
      (entry) => entry.plan.userId === userId && entry.item && `${entry.item.brand} ${entry.item.model}` === model,
    ) ?? plans.find((entry) => entry.plan.userId === userId)
    return row?.plan.amountPerPeriodNgn || 0
  }

  async function confirmRemittance(entry: AdminRemittanceRow) {
    setBusy(true)
    setError('')
    try {
      await api(`/admin/remittances/${entry.remittance.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ decision: 'CONFIRMED' }),
      })
      setRemittances((current) =>
        current.map((row) =>
          row.remittance.id === entry.remittance.id
            ? { ...row, remittance: { ...row.remittance, status: 'CONFIRMED' } }
            : row,
        ),
      )
      const updated = await api<{ plans: AdminPlanRow[]; remittances: AdminRemittanceRow[] }>('/admin/installments', token)
      setPlans(updated.plans)
      setRemittances(updated.remittances)
      setOverview((current) => current ? {
        ...current,
        pendingRemittances: Math.max(0, current.pendingRemittances - 1),
      } : current)
      showNotice(
        entry.remittance.tokenRequested
          ? `Remittance confirmed for ${entry.fullName} — token request approved and issued.`
          : 'Remittance confirmed and installment progress updated.',
      )
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function saveTerms(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/admin/settings/terms', token, {
        method: 'PUT',
        body: JSON.stringify({ content: terms }),
      })
      setTermsEditorOpen(false)
      showNotice('Terms & Conditions updated. The latest version will appear at the next sign in.')
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function saveBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api<BankDetails>('/admin/settings/bank', token, {
        method: 'PUT',
        body: JSON.stringify(bank),
      })
      setBank(result)
      showNotice('Activation bank details updated.')
    } catch (issue) {
      showError(issue)
    } finally {
      setBusy(false)
    }
  }

  async function saveMarqueeSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!marqueeLoaded) {
      setMarqueeFeedback('Banner settings have not loaded. Refresh the settings before saving.')
      setMarqueeFeedbackType('error')
      return
    }
    setMarqueeBusy(true)
    setMarqueeFeedback('')
    setMarqueeFeedbackType(null)
    try {
      await saveChristmasMarqueeConfig(marqueeConfig, token)
      setMarqueeFeedback('Banner settings saved for all users.')
      setMarqueeFeedbackType('success')
    } catch (issue) {
      setMarqueeFeedback(issue instanceof Error ? issue.message : 'Banner settings could not be saved.')
      setMarqueeFeedbackType('error')
    } finally {
      setMarqueeBusy(false)
    }
  }

  const visiblePayments = payments.filter((payment) => payment.status === activationFilter)
  const normalizedMemberSearch = memberSearch.trim().toLowerCase()
  const registrationNumberById = new Map(
    [...users]
      .sort((first, second) => safeDate(first.createdAt).getTime() - safeDate(second.createdAt).getTime())
      .map((user, index) => [user.id, index + 1]),
  )
  const visibleUsersBySearch = users.filter((user) => {
    if (!normalizedMemberSearch) return true
    return [
      user.fullName,
      user.email,
      user.username ?? '',
      user.customerProfile?.phoneNumber ?? '',
      user.acCode ?? '',
    ].some((value) => value.toLowerCase().includes(normalizedMemberSearch))
  })
  const registeredUsers = visibleUsersBySearch
  const activeUsers = visibleUsersBySearch.filter((user) => user.hasInstallmentPlan)
  const activeCount = users.filter((user) => user.hasInstallmentPlan).length
  const selectedItemPlans = selectedCatalogItem && Array.isArray(plans)
    ? plans.filter((row) => row?.plan?.catalogItemId === selectedCatalogItem.id)
    : []
  const selectedMemberPlans = selectedMember
    ? plans.filter((row) => row.plan.userId === selectedMember.id)
    : []
  const pendingCount = (name: AdminTab): number => {
    if (name === 'Activations') return overview?.pendingPayments ?? 0
    if (name === 'Plan Requests') return planRequests.filter((entry) => entry.request.status === 'PENDING').length
    if (name === 'Monthly Remittance') return monthlyPayments.filter((payment) => payment.status === 'PENDING').length
    if (name === 'Withdrawal Requests') return withdrawals.filter((entry) => entry.request.status === 'PENDING').length
    if (name === 'Token Payments') return overview?.pendingTokenPayments ?? 0
    return 0
  }

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden lg:flex w-[250px] flex-col overflow-y-auto border-r border-slate-100 bg-white px-5 py-6 lg:flex">
        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0B2545] p-1.5">
            <img src="/gastine-supa-trade-logo.jpeg" alt="Gastine Supa Trade logo" className="h-full w-full object-contain" />
          </div>
          <span className="min-w-0 leading-tight">
            <span className="block text-sm font-extrabold tracking-[.19em] text-slate-900">FAIR-BUY</span>
            <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-wide text-slate-400">Gastine Supa Trade Limited</span>
          </span>
        </div>
        <div className="mb-6 rounded-xl bg-[#0B2545] px-4 py-3.5 text-white">
          <div className="flex items-center gap-2 text-xs font-bold">
            <BadgeCheck size={16} className="text-[#F0E3B8]" /> Admin workspace
          </div>
          <p className="mt-1.5 text-[10px] text-[#F0E3B8]/65">Manage your Fair Buy community</p>
        </div>
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.17em] text-slate-400">Management</p>
        <nav className="space-y-1">
          {sections.map(({ name, icon: Icon }) => (
            <button
              key={name}
              onClick={() => setTab(name)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                tab === name ? 'bg-[#F5EBCC] text-[#A67C00]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <Icon size={18} />
              {name}
              {pendingCount(name) > 0 ? (
                <span className="ml-auto rounded-full bg-[#0B2545] px-2 py-0.5 text-[10px] text-white">
                  {pendingCount(name)}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl bg-[#F5EBCC] p-4">
          <p className="text-xs font-bold text-slate-800">Keep the community moving</p>
          <p className="mt-1.5 text-[11px] leading-5 text-slate-500">Review receipts and remit payments promptly.</p>
        </div>
        <button onClick={onLogout} className="mt-5 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-800">
          <LogOut size={18} /> Sign out
        </button>
      </aside>

      <main className="lg:pl-[250px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-slate-100 bg-white/90 px-5 backdrop-blur-xl sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation"
              aria-expanded={mobileNavOpen}
              aria-controls="admin-mobile-navigation"
              className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu size={19} />
            </button>
            {tab !== 'Overview' && (
              <button
                type="button"
                onClick={() => setTab('Overview')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
              >
                <ArrowLeft size={15} /> <span className="hidden sm:inline">Back to overview</span><span className="sm:hidden">Back</span>
              </button>
            )}
            <div>
              <p className="text-sm font-bold text-slate-900">{tab}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">Fair Buy administration</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <InstallAppButton />
            <span className="hidden items-center gap-2 rounded-full bg-[#F5EBCC] px-3 py-2 text-xs font-bold text-[#A67C00] sm:inline-flex">
              <ShieldCheck size={14} /> Administrator
            </span>
            <button onClick={onLogout} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">
              <LogOut size={15} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close admin navigation"
              className="absolute inset-0 bg-slate-950/50"
            />
            <aside
              id="admin-mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label="Admin navigation"
              className="absolute inset-y-0 left-0 flex w-[min(85vw,300px)] flex-col overflow-y-auto bg-white px-5 py-6 shadow-2xl"
            >
              <div className="mb-8 flex items-center justify-between gap-3 px-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0B2545] p-1.5">
                    <img src="/gastine-supa-trade-logo.jpeg" alt="Gastine Supa Trade logo" className="h-full w-full object-contain" />
                  </div>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-sm font-extrabold tracking-[.19em] text-slate-900">FAIR-BUY</span>
                    <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-wide text-slate-400">Gastine Supa Trade Limited</span>
                  </span>
                </div>
                <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close admin navigation" className="rounded-full p-2 text-slate-400 hover:bg-slate-100">
                  <X size={19} />
                </button>
              </div>
              <div className="mb-6 rounded-xl bg-[#0B2545] px-4 py-3.5 text-white">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <BadgeCheck size={16} className="text-[#F0E3B8]" /> Admin workspace
                </div>
                <p className="mt-1.5 text-[10px] text-[#F0E3B8]/65">Manage your Fair Buy community</p>
              </div>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.17em] text-slate-400">Management</p>
              <nav aria-label="Admin sections" className="space-y-1">
                {sections.map(({ name, icon: Icon }) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setTab(name)
                      setMobileNavOpen(false)
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                      tab === name ? 'bg-[#F5EBCC] text-[#A67C00]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                    }`}
                  >
                    <Icon size={18} />
                    {name}
                    {pendingCount(name) > 0 && (
                      <span className="ml-auto rounded-full bg-[#0B2545] px-2 py-0.5 text-[10px] text-white">{pendingCount(name)}</span>
                    )}
                  </button>
                ))}
              </nav>
              <div className="mt-auto rounded-2xl bg-[#F5EBCC] p-4">
                <p className="text-xs font-bold text-slate-800">Keep the community moving</p>
                <p className="mt-1.5 text-[11px] leading-5 text-slate-500">Review receipts and remit payments promptly.</p>
              </div>
              <button onClick={onLogout} className="mt-5 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-800">
                <LogOut size={18} /> Sign out
              </button>
            </aside>
          </div>
        )}

        <div className="mx-auto max-w-[1500px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
          {(error || loadError || notice) && (
            <div role={error || loadError ? 'alert' : 'status'} className={`mb-6 flex justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${error || loadError ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-[#E5D9A8] bg-[#F5EBCC] text-[#8a6d00]'}`}>
              <span className="self-center">{error || loadError || notice}</span>
              <span className="flex shrink-0 items-center gap-2">
                {(error || loadError) && (
                  <button
                    type="button"
                    onClick={retryLoad}
                    className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                  >
                    Retry
                  </button>
                )}
                <button onClick={() => { setError(''); setLoadError(''); setNotice('') }} aria-label="Dismiss"><X size={17} /></button>
              </span>
            </div>
          )}

          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[.17em] text-[#A67C00]">Fair Buy Operations</p>
              <h1 className="text-3xl font-semibold tracking-[-.04em] text-slate-950">
                {tab === 'Overview' ? 'Your overview' : tab === 'Activations' ? 'Activation reviews' : tab === 'Plan Requests' ? 'Plan request reviews' : tab === 'Monthly Remittance' ? 'Monthly payment reviews' : tab === 'Withdrawal Requests' ? 'Withdrawal reviews' : tab === 'Token Payments' ? 'Token payment reviews' : tab === 'Catalog' ? 'Product catalog' : tab === 'Installments' ? 'Installment activity' : tab === 'Special Account' ? 'Special Account PINs' : tab === 'Users' ? 'Account management' : tab === 'Messages' ? 'Member messages' : 'Portal settings'}
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                {tab === 'Overview' ? 'A quick pulse on the Fair Buy community.' : 'Keep your marketplace and member accounts up to date.'}
              </p>
            </div>
            {tab === 'Catalog' && (
              <button onClick={() => editCatalog()} className="primary-button">
                <Plus size={16} /> Add catalog item
              </button>
            )}
          </div>

          {tab === 'Overview' && overview && (
            <>
              <section className="mb-7 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                <div className="mb-5 flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><LayoutDashboard size={19} /></span>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Account summary</h2>
                    <p className="mt-1 text-xs text-slate-400">A snapshot of every account on the platform.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-500">Total accounts</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{users.length.toLocaleString('en-NG')}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{activeCount} active (running a plan) · {users.length - activeCount} non-active</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-500">Active roles</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{new Set(users.map((user) => user.role)).size}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {(['CUSTOMER', 'AGENT', 'ADMIN', 'USER'] as const)
                        .map((role) => {
                          const count = users.filter((user) => user.role === role).length
                          return count ? `${count} ${role.toLowerCase()}${count === 1 ? '' : 's'}` : ''
                        })
                        .filter(Boolean)
                        .join(' · ') || 'No accounts yet'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-semibold text-slate-500">Recent signups</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                      {users.filter((user) => Date.now() - safeDate(user.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000).length.toLocaleString('en-NG')}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">New accounts in the last 30 days</p>
                  </div>
                </div>
              </section>
              <section className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <MetricCard icon={Users} label="Total members" value={overview.totalUsers} note={`${overview.approvedUsers} active accounts`} tone="green" />
                <MetricCard icon={Clock3} label="Activation reviews" value={overview.pendingPayments} note="Receipts waiting for review" tone="amber" />
                <MetricCard icon={Banknote} label="Token payments" value={overview.pendingTokenPayments} note="Receipts waiting for confirmation" tone="amber" />
                <MetricCard icon={Banknote} label="Active plans" value={overview.activePlans} note={`${overview.pendingRemittances} remittances to confirm`} tone="blue" />
                <MetricCard icon={Package} label="Catalog items" value={catalog.length} note={`${catalog.filter((item) => item.inStock).length} currently in stock`} tone="violet" />
              </section>
              <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
                <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">Activation queue</h2>
                      <p className="mt-1 text-xs text-slate-400">Review ₦2,000 payments to unlock accounts.</p>
                    </div>
                    <button onClick={() => setTab('Activations')} className="text-xs font-bold text-[#A67C00]">View queue <ArrowRight size={13} className="ml-1 inline" /></button>
                  </div>
                  {payments.filter((payment) => payment.status === 'PENDING').slice(0, 4).map((payment) => (
                    <div key={payment.id} className="flex items-center gap-3 border-t border-slate-100 py-3.5 first:border-0">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><Users size={16} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-800">{payment.fullName}</p>
                        <p className="mt-1 truncate text-[10px] text-slate-400">{payment.email}</p>
                      </div>
                      <span className="text-xs font-bold text-slate-800">{formatNaira(payment.amountNgn)}</span>
                    </div>
                  ))}
                  {!payments.some((payment) => payment.status === 'PENDING') && <QuietEmpty text="No activation receipts need review." />}
                </section>
                <section className="rounded-2xl bg-[#0B2545] p-6 text-white">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-[#F0E3B8]"><ArrowDownRight size={19} /></span>
                  <p className="mt-6 text-xs font-semibold uppercase tracking-[.15em] text-[#F0E3B8]/65">Needs your attention</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">{overview.pendingRemittances} remittance{overview.pendingRemittances === 1 ? '' : 's'} to confirm</h2>
                  <p className="mt-2 text-sm leading-6 text-[#F0E3B8]/75">Confirm a member’s payment to update their installment progress.</p>
                  <button onClick={() => setTab('Installments')} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-[#A67C00] transition hover:bg-[#F5EBCC]">
                    Review remittances <ArrowRight size={15} />
                  </button>
                </section>
              </div>
            </>
          )}

          {tab === 'Activations' && (
            <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
              <div className="mb-5 flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><ShieldCheck size={19} /></span>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Activation payment review</h2>
                  <p className="mt-1 text-xs text-slate-400">Open a receipt to review payment details and update account access.</p>
                </div>
                <span className="ml-auto rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">{payments.filter((payment) => payment.status === 'PENDING').length} pending</span>
              </div>
              <div className="mb-5 flex flex-wrap gap-2">
                {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((status) => {
                  const count = payments.filter((payment) => payment.status === status).length
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setActivationFilter(status)}
                      className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                        activationFilter === status
                          ? 'bg-[#0B2545] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {status === 'PENDING' ? 'Pending' : status === 'APPROVED' ? 'Confirmed' : 'Rejected'} ({count})
                    </button>
                  )
                })}
              </div>
              {visiblePayments.length ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  {visiblePayments.map((payment) => (
                    <article key={payment.id} className="rounded-2xl border border-slate-100 p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{payment.fullName}</h3>
                          <p className="mt-1 text-xs text-slate-400">{payment.email}</p>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          payment.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-700'
                            : payment.status === 'APPROVED'
                              ? 'bg-[#F5EBCC] text-[#A67C00]'
                              : 'bg-rose-50 text-rose-700'
                        }`}>{payment.status === 'APPROVED' ? 'Confirmed' : payment.status}</span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                        <InfoField label="Amount" value={formatNaira(payment.amountNgn)} />
                        <InfoField label="Received" value={formatDate(payment.createdAt)} />
                        <InfoField label="Sender name" value={payment.senderName} />
                        <InfoField label="Reference" value={payment.paymentReference} />
                      </div>
                      <button type="button" onClick={() => setSelectedPayment(payment)} className="mt-4 block w-full cursor-zoom-in rounded-xl text-left" aria-label={`View payment receipt from ${payment.fullName}`}>
                        <AuthenticatedImage path={payment.receiptUrl} token={token} alt={`Activation receipt from ${payment.fullName}`} className="h-48 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain" />
                      </button>
                      <div className="mt-4 flex gap-3">
                        <button type="button" onClick={() => setSelectedPayment(payment)} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50"><Eye size={14} className="mr-1 inline" /> View payment</button>
                        {payment.status === 'PENDING' && (
                          <>
                            <button disabled={busy} onClick={() => void reviewActivation(payment, 'REJECTED')} className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Reject</button>
                            <button disabled={busy} onClick={() => void reviewActivation(payment, 'APPROVED')} className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#12335c] disabled:opacity-50"><Check size={14} className="mr-1 inline" /> Confirm payment &amp; activate</button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : <QuietEmpty text={`There are no ${activationFilter.toLowerCase()} activation receipts.`} />}
            </section>
          )}

          {tab === 'Plan Requests' && (
            <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900">Plan requests and first-payment receipts</h2>
                <p className="mt-1 text-xs text-slate-400">Review the submitted receipt and payment amount before accepting and funding a plan.</p>
              </div>
              {planRequests.length ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  {planRequests.map((entry) => (
                    <article key={entry.request.id} className="rounded-xl border border-slate-100 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div><h3 className="text-sm font-bold text-slate-800">{entry.item ? `${entry.item.brand} ${entry.item.model}` : 'Installment plan request'}</h3><p className="mt-1 text-xs text-slate-400">{entry.fullName} · {entry.email}</p></div>
                        <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${entry.request.status === 'APPROVED' ? 'bg-[#F5EBCC] text-[#A67C00]' : entry.request.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{entry.request.status}</span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                        <InfoField label="Schedule" value={`${entry.request.frequency} · ${entry.request.totalPeriods} payments`} />
                        <InfoField label="Total plan balance" value={formatNaira(entry.request.totalPriceNgn)} />
                        <InfoField label="First payment" value={formatNaira(entry.request.amountPerPeriodNgn)} />
                        <InfoField label="Reference" value={entry.request.paymentReference} />
                        <InfoField label="Delivery recipient" value={entry.request.deliveryName || 'Not provided'} />
                        <InfoField label="Delivery phone" value={entry.request.deliveryPhone || 'Not provided'} />
                      </div>
                      <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                        <span className="font-semibold text-slate-500">Delivery address: </span>
                        {entry.request.deliveryAddress || 'Not provided'}
                      </p>
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <AuthenticatedImage path={entry.request.receiptUrl} token={token} alt={`Plan payment receipt from ${entry.fullName}`} className="h-20 w-28 rounded-lg border border-slate-100 bg-slate-50 object-contain" />
                        <button type="button" onClick={() => setSelectedPlanRequest(entry)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">Review receipt</button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <QuietEmpty text="No plan requests have been submitted." />}
            </section>
          )}

          {tab === 'Monthly Remittance' && (
            <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900">Monthly remittance review</h2>
                <p className="mt-1 text-xs text-slate-400">Open a member’s receipt to verify the recurring ₦2,000 charge and restore access.</p>
              </div>
              {monthlyPayments.length ? (
                <div className="space-y-3">
                  {monthlyPayments.map((payment) => (
                    <button key={payment.id} type="button" onClick={() => setSelectedMonthlyPayment(payment)} className="grid w-full gap-3 rounded-xl border border-slate-100 p-4 text-left transition hover:border-[#E5D9A8] hover:bg-[#F5EBCC]/30 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                      <span><span className="block text-sm font-bold text-slate-800">{payment.fullName}</span><span className="mt-1 block text-xs text-slate-400">{payment.email} · {formatDate(payment.createdAt)}</span></span>
                      <span className="text-sm font-bold text-slate-800">{formatNaira(payment.amountNgn)}</span>
                      <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${payment.status === 'APPROVED' ? 'bg-[#F5EBCC] text-[#A67C00]' : payment.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{payment.status}</span>
                    </button>
                  ))}
                </div>
              ) : <QuietEmpty text="No monthly remittance receipts have been submitted." />}
            </section>
          )}

          {tab === 'Withdrawal Requests' && (
            <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900">Withdrawal requests</h2>
                <p className="mt-1 text-xs text-slate-400">Review the claim and the user’s registered account details before releasing funds/items.</p>
              </div>
              {itemClaims.length > 0 && (
                <div className="mb-6">
                  <h3 className="mb-3 text-sm font-bold text-slate-800">Completed installment item claims</h3>
                  <div className="space-y-3">
                    {itemClaims.map((row) => (
                      <article key={row.claim.id} className="rounded-xl border border-slate-100 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-bold text-slate-800">{row.fullName}</h4>
                            <p className="mt-1 text-xs text-slate-400">{row.email} · requested {formatDate(row.claim.requestedAt)}</p>
                          </div>
                          <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${row.claim.status === 'CLAIMED' ? 'bg-emerald-50 text-emerald-700' : row.claim.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                            {row.claim.status === 'CLAIMED' ? 'Collected' : row.claim.status === 'REJECTED' ? 'Rejected' : 'Awaiting pickup'}
                          </span>
                        </div>
                        <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
                          <InfoField label="Item" value={row.item ? `${row.item.brand} ${row.item.model}` : 'Unknown item'} />
                          <InfoField label="Size" value={row.item?.inchesOrSize || '—'} />
                          <InfoField label="Category" value={row.item?.category || '—'} />
                          <InfoField label="Plan reference" value={row.claim.planId.slice(0, 8).toUpperCase()} />
                          <InfoField label="Item price" value={row.item ? formatNaira(row.item.priceNgn) : '—'} />
                          <InfoField label="Requested" value={formatDate(row.claim.requestedAt)} />
                        </div>
                        {row.claim.status === 'CLAIM_REQUESTED' && (
                          <div className="mt-4 flex justify-end gap-2">
                            <button disabled={busy} onClick={() => void reviewItemClaim(row, 'REJECTED')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 disabled:opacity-50">Reject</button>
                            <button disabled={busy} onClick={() => void reviewItemClaim(row, 'CLAIMED')} className="rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Mark collected</button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              )}
              {withdrawals.length ? (
                <div className="space-y-4">
                  {withdrawals.map((entry) => (
                    <article key={entry.request.id} className="rounded-xl border border-slate-100 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div><h3 className="text-sm font-bold text-slate-800">{entry.fullName}</h3><p className="mt-1 text-xs text-slate-400">{entry.email} · {entry.role}</p></div>
                        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold text-slate-600">{entry.request.type === 'SPECIAL_ACCOUNT' ? 'Special Account' : entry.request.type === 'CASH' ? 'Cash (Commission)' : entry.request.type}</span>
                      </div>
                      <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
                        <InfoField label="Claim amount" value={formatNaira(entry.request.amountNgn)} />
                        {entry.request.type === 'ITEM' && <InfoField label="Selected item" value={entry.request.item ? `${entry.request.item.brand} ${entry.request.item.model}` : 'Not provided'} />}
                        {entry.request.type === 'SPECIAL_ACCOUNT' && <InfoField label="Funds source" value="Shared Special Account balance" />}
                        <InfoField label="Bank account" value={entry.customerProfile?.bankAccountNumber ?? 'Not provided'} />
                        <InfoField label="Account name" value={entry.customerProfile?.bankAccountName ?? 'Not provided'} />
                        <InfoField label="Bank" value={entry.customerProfile?.bankName ?? 'Not provided'} />
                        {entry.role === 'AGENT' && <InfoField label="Commission balance" value={formatNaira(entry.commissionBalanceNgn)} />}
                        <InfoField label="Status" value={entry.request.status} />
                      </div>
                      {entry.request.status === 'PENDING' && <div className="mt-4 flex justify-end gap-2">
                        <button disabled={busy} onClick={() => void reviewWithdrawal(entry, 'REJECTED')} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 disabled:opacity-50">Reject</button>
                        <button disabled={busy} onClick={() => void reviewWithdrawal(entry, 'RELEASED')} className="rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Release</button>
                      </div>}
                    </article>
                  ))}
                </div>
              ) : <QuietEmpty text="No withdrawal requests have been submitted." />}
            </section>
          )}

          {tab === 'Token Payments' && (
            <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
              <div className="mb-5 flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><Banknote size={19} /></span>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Token purchase review</h2>
                  <p className="mt-1 text-xs text-slate-400">Confirm a transfer to credit the exact token amount purchased.</p>
                </div>
                <span className="ml-auto rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">{tokenPayments.filter((payment) => payment.status === 'PENDING').length} pending</span>
              </div>
              {tokenPayments.length ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  {tokenPayments.map((payment) => (
                    <article key={payment.id} className="rounded-2xl border border-slate-100 p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{payment.fullName}</h3>
                          <p className="mt-1 text-xs text-slate-400">{payment.email}</p>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${payment.status === 'PENDING' ? 'bg-amber-50 text-amber-700' : payment.status === 'APPROVED' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-rose-50 text-rose-700'}`}>
                          {payment.status === 'APPROVED' ? 'Confirmed' : payment.status}
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                        <InfoField label="Plan" value={payment.planName} />
                        <InfoField label="Tokens" value={payment.tokensPurchased.toLocaleString('en-NG')} />
                        <InfoField label="Amount" value={formatNaira(payment.amountNgn)} />
                        <InfoField label="Submitted" value={formatDate(payment.createdAt)} />
                        <InfoField label="Sender" value={payment.senderName} />
                        <InfoField label="Reference" value={payment.paymentReference} />
                      </div>
                      <button type="button" onClick={() => setSelectedTokenPayment(payment)} className="mt-4 block w-full cursor-zoom-in rounded-xl text-left" aria-label={`View token payment receipt from ${payment.fullName}`}>
                        <AuthenticatedImage path={payment.receiptUrl} token={token} alt={`Token payment receipt from ${payment.fullName}`} className="h-48 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain" />
                      </button>
                      <div className="mt-4 flex gap-3">
                        <button type="button" onClick={() => setSelectedTokenPayment(payment)} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50"><Eye size={14} className="mr-1 inline" /> View payment</button>
                        {payment.status === 'PENDING' && (
                          <>
                            <button type="button" disabled={busy} onClick={() => void reviewTokenPayment(payment, 'REJECTED')} className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Reject</button>
                            <button type="button" disabled={busy} onClick={() => void reviewTokenPayment(payment, 'APPROVED')} className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#12335c] disabled:opacity-50"><Check size={14} className="mr-1 inline" /> Confirm &amp; credit {payment.tokensPurchased}</button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : <QuietEmpty text="No token purchase receipts have been submitted." />}
            </section>
          )}

          {tab === 'Catalog' && (
            <div className="space-y-5">
              {catalogFormOpen && (
                <section className="rounded-2xl border border-[#E5D9A8] bg-white p-5 sm:p-7">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h2 className="font-semibold text-slate-900">{editingItem ? 'Edit catalog item' : 'Add catalog item'}</h2>
                      <p className="mt-1 text-xs text-slate-400">Changes are reflected in the member catalog immediately.</p>
                    </div>
                    <button onClick={closeCatalogForm} aria-label="Close catalog form" className="rounded-full p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
                  </div>
                  <form onSubmit={saveCatalog} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <label className="block text-xs font-semibold text-slate-600">
                      Category
                      <input required list="catalog-category-suggestions" value={catalogDraft.category} onChange={(event) => setCatalogDraft({ ...catalogDraft, category: event.target.value })} placeholder="Television" className="form-control mt-2" />
                      <datalist id="catalog-category-suggestions">
                        {categorySuggestions.map((name) => <option key={name} value={name} />)}
                      </datalist>
                    </label>
                    <label className="block text-xs font-semibold text-slate-600">
                      Brand
                      <input required list="catalog-brand-suggestions" value={catalogDraft.brand} onChange={(event) => setCatalogDraft({ ...catalogDraft, brand: event.target.value })} placeholder={brandsForCategory(catalogDraft.category)[0] ?? 'Samsung'} className="form-control mt-2" />
                      <datalist id="catalog-brand-suggestions">
                        {brandsForCategory(catalogDraft.category).map((name) => <option key={name} value={name} />)}
                      </datalist>
                      <span className="mt-1 block text-[10px] font-normal text-slate-400">Pick a suggested brand or type your own if it is not listed.</span>
                    </label>
                    <DraftField label="Model" value={catalogDraft.model} onChange={(value) => setCatalogDraft({ ...catalogDraft, model: value })} placeholder="Crystal UHD" />
                    <label className="block text-xs font-semibold text-slate-600">
                      Inches or size
                      <input required list="catalog-size-suggestions" value={catalogDraft.inchesOrSize} onChange={(event) => setCatalogDraft({ ...catalogDraft, inchesOrSize: event.target.value })} placeholder={sizesForCategory(catalogDraft.category)[0] ?? '55 inch'} className="form-control mt-2" />
                      {sizesForCategory(catalogDraft.category).length > 0 && (
                        <datalist id="catalog-size-suggestions">
                          {sizesForCategory(catalogDraft.category).map((name) => <option key={name} value={name} />)}
                        </datalist>
                      )}
                    </label>
                    <DraftField label="Color / variant" value={catalogDraft.color} onChange={(value) => setCatalogDraft({ ...catalogDraft, color: value })} placeholder="Black, White, Silver" />
                    <label className="block text-xs font-semibold text-slate-600">
                      Selectable size / model options
                      <input value={catalogDraft.sizeOptions} onChange={(event) => setCatalogDraft({ ...catalogDraft, sizeOptions: event.target.value })} placeholder="6x6, 6x4.5, 4.5x6  (comma separated)" className="form-control mt-2" />
                      <span className="mt-1 block text-[10px] font-normal text-slate-400">Comma-separated options customers can pick from, e.g. TV inches or mattress sizes. Leave empty for a single-size product.</span>
                    </label>
                    <DraftField label="Condition" value={catalogDraft.condition} onChange={(value) => setCatalogDraft({ ...catalogDraft, condition: value })} placeholder="New / refurbished" />
                    <DraftField label="Price (₦)" type="text" inputMode="decimal" value={catalogDraft.priceNgn} onChange={(value) => setCatalogDraft({ ...catalogDraft, priceNgn: value })} placeholder="785000" />
                    <label className="block text-xs font-semibold text-slate-600">
                      Product image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={catalogImageUploading}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0]
                          event.currentTarget.value = ''
                          if (file) void uploadCatalogImage(file)
                        }}
                        className="form-control mt-2 file:mr-3 file:rounded-lg file:border-0 file:bg-[#F5EBCC] file:px-3 file:py-2 file:text-xs file:font-bold file:text-[#A67C00]"
                      />
                      <span className="mt-1 block text-[10px] font-normal text-slate-400">
                        {catalogImageUploading ? 'Uploading image to Cloudinary…' : 'JPEG, PNG or WebP, up to 5 MB.'}
                      </span>
                      {catalogImageError && <span role="alert" className="mt-1 block text-[10px] font-semibold text-rose-600">{catalogImageError}</span>}
                    </label>
                    <div className="flex h-[106px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-200 bg-slate-50 p-2">
                      {catalogImagePreview || catalogDraft.imageUrl ? (
                        <img
                          src={catalogImagePreview || catalogDraft.imageUrl || undefined}
                          alt="Product image preview"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">No product image selected</span>
                      )}
                    </div>
                    <label className="flex items-center gap-3 self-end rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">
                      <input type="checkbox" checked={catalogDraft.inStock} onChange={(event) => setCatalogDraft({ ...catalogDraft, inStock: event.target.checked })} className="h-4 w-4 accent-[#C9A227]" />
                      Available in stock
                    </label>
                    <label className="block text-xs font-semibold text-slate-600 sm:col-span-2 xl:col-span-3">
                      Full description
                      <textarea required minLength={1} maxLength={2000} rows={4} value={catalogDraft.description} onChange={(event) => setCatalogDraft({ ...catalogDraft, description: event.target.value })} className="form-control mt-2 resize-y" placeholder="The complete product description shown to customers…" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-600 sm:col-span-2 xl:col-span-3">
                      Specifications and other information
                      <textarea required minLength={1} maxLength={5000} rows={3} value={catalogDraft.specs} onChange={(event) => setCatalogDraft({ ...catalogDraft, specs: event.target.value })} className="form-control mt-2 resize-y" placeholder="Technical specifications and any other relevant information…" />
                    </label>
                    <div className="flex gap-3 sm:col-span-2 xl:col-span-3">
                      <button disabled={busy || catalogImageUploading} className="primary-button"><Save size={15} /> {busy ? 'Saving…' : editingItem ? 'Save changes' : 'Add item'}</button>
                      <button type="button" disabled={catalogImageUploading} onClick={closeCatalogForm} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                    </div>
                  </form>
                </section>
              )}
              <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
                <div className="flex min-w-0 flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900">All products</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {normalizedCatalogSearch
                        ? `Showing ${filteredCatalog.length} of ${catalog.length} catalog items`
                        : `${catalog.length} catalog items`}
                    </p>
                  </div>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      setCatalogSearch((current) => current.trim())
                    }}
                    className="flex w-full min-w-0 items-center gap-2 sm:max-w-xl"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 focus-within:border-[#C9A227]">
                      <input
                        type="text"
                        value={catalogSearch}
                        onChange={(event) => setCatalogSearch(event.target.value)}
                        placeholder="Search product by name, brand, category, or description..."
                        aria-label="Search catalog products"
                        className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
                      />
                      {normalizedCatalogSearch && (
                        <button
                          type="button"
                          onClick={() => setCatalogSearch('')}
                          aria-label="Clear catalog search"
                          title="Clear"
                          className="shrink-0 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    <button type="submit" className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0B2545] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-[#12335c]">
                      <Search size={14} /> Search
                    </button>
                  </form>
                </div>
                <div className="overflow-x-auto">
                  {filteredCatalog.length ? (
                    <table className="w-full min-w-[780px] text-left">
                      <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        <tr><th className="px-5 py-3">S/N</th><th className="px-5 py-3">Product</th><th className="px-5 py-3">Category</th><th className="px-5 py-3">Size</th><th className="px-5 py-3">Price</th><th className="px-5 py-3">Stock</th><th className="px-5 py-3">Actions</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCatalog.map((item, index) => (
                          <tr key={item.id}>
                            <td className="px-5 py-4 text-xs font-bold text-slate-500">{index + 1}</td>
                            <td className="px-5 py-4">
                              <button type="button" onClick={() => setSelectedCatalogItem(item)} className="flex items-center gap-3 text-left">
                                <span className="grid h-12 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-50">
                                  {item.imageUrl ? <CatalogImage path={item.imageUrl} token={token} alt="" className="h-full w-full object-contain" /> : <Package size={18} className="text-slate-400" />}
                                </span>
                                <span>
                                  <span className="block text-xs font-bold text-slate-800">{item.brand} {item.model}</span>
                                  <span className="mt-1 block max-w-xs truncate text-[10px] text-slate-400">{item.specs}</span>
                                </span>
                              </button>
                            </td>
                            <td className="px-5 py-4 text-xs text-slate-600">{item.category}</td>
                            <td className="px-5 py-4 text-xs text-slate-600">{item.inchesOrSize}</td>
                            <td className="px-5 py-4 text-xs font-bold text-slate-800">{formatNaira(item.priceNgn)}</td>
                            <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.inStock ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-slate-100 text-slate-500'}`}>{item.inStock ? 'In stock' : 'Unavailable'}</span></td>
                            <td className="px-5 py-4"><div className="flex gap-2"><button onClick={() => setSelectedCatalogItem(item)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Details</button><button onClick={() => editCatalog(item)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50">Edit</button><button disabled={busy} onClick={() => void deleteCatalog(item)} aria-label={`Remove ${item.model}`} className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:text-rose-600"><Trash2 size={14} /></button></div></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : normalizedCatalogSearch ? (
                    <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
                      <Package size={22} className="text-slate-300" />
                      <p className="text-sm font-medium text-slate-600">No matching products found</p>
                      <button type="button" onClick={() => setCatalogSearch('')} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50">
                        Reset search
                      </button>
                    </div>
                  ) : (
                    <QuietEmpty text="There are no catalog items yet. Add the first product above." />
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'Special Account' && (
            <SpecialAccountAdminSection token={token} users={users} />
          )}

          {tab === 'Messages' && (
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><Send size={18} /></span>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Send a message to all members</h2>
                    <p className="mt-1 text-xs leading-5 text-slate-400">The message appears instantly inside every member's notification bell.</p>
                  </div>
                </div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    setMessageError('')
                    if (messageTitle.trim().length < 3 || messageBody.trim().length < 3) {
                      setMessageError('Enter a title and a message of at least 3 characters.')
                      return
                    }
                    setMessageBusy(true)
                    api<{ notification: AppNotification }>('/admin/notifications', token, {
                      method: 'POST',
                      body: JSON.stringify({ title: messageTitle.trim(), body: messageBody.trim() }),
                    })
                      .then((data) => {
                        setSentMessages((current) => [data.notification, ...current])
                        setMessageTitle('')
                        setMessageBody('')
                        setNotice('Message sent to all members.')
                      })
                      .catch((issue) => {
                        setMessageError(issue instanceof Error ? issue.message : 'The message could not be sent.')
                      })
                      .finally(() => setMessageBusy(false))
                  }}
                  className="space-y-4"
                >
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-700">Title</span>
                    <input
                      type="text"
                      value={messageTitle}
                      onChange={(event) => setMessageTitle(event.target.value)}
                      className="form-control"
                      maxLength={120}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-700">Message</span>
                    <textarea
                      value={messageBody}
                      onChange={(event) => setMessageBody(event.target.value)}
                      rows={5}
                      className="form-control resize-y"
                      maxLength={2000}
                    />
                  </label>
                  {messageError && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700">{messageError}</p>}
                  <button disabled={messageBusy} className="primary-button">
                    <Send size={15} /> {messageBusy ? 'Sending…' : 'Send to all members'}
                  </button>
                </form>
              </section>

              <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-900">Sent messages</h2>
                  <p className="mt-1 text-xs text-slate-400">The latest 50 broadcasts, newest first.</p>
                </div>
                <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100">
                  {sentMessages.length ? (
                    sentMessages.map((message) => (
                      <article key={message.id} className="px-5 py-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0B2545]">{message.title}</p>
                            <p className="mt-1 text-xs leading-5 text-slate-600">{message.body}</p>
                            <p className="mt-1.5 text-[10px] text-slate-400">{formatDate(message.createdAt)}</p>
                          </div>
                          <Bell size={15} className="shrink-0 text-[#A67C00]" />
                        </div>
                      </article>
                    ))
                  ) : (
                    <p className="px-5 py-10 text-center text-xs text-slate-500">No messages sent yet.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'Users' && (
            <div className="space-y-6">
            <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
              <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Registered Accounts</h2>
                  <p className="mt-1 text-xs text-slate-400">Newest registered accounts appear first.</p>
                </div>
                <label className="relative block w-full sm:max-w-xs">
                  <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(event) => setMemberSearch(event.target.value)}
                    placeholder="Search name, email, username, phone or account code"
                    aria-label="Search members"
                    className="form-control pl-9"
                  />
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[940px] text-left">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    <tr><th className="px-5 py-3">S/N</th><th className="px-5 py-3">Member (click to view full profile)</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Activation</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">Token balance</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registeredUsers.map((user) => {
                      const draft = userDrafts[user.id] ?? { tokenBalance: String(user.tokenBalance), role: user.role, activationStatus: user.activationStatus }
                      return (
                        <tr key={user.id}>
                          <td className="px-5 py-4 text-xs font-bold text-slate-500">{registrationNumberById.get(user.id)}</td>
                          <td className="px-5 py-4">
                            <button type="button" onClick={() => setSelectedMember(user)} className="text-left">
                              <span className="block text-xs font-bold text-slate-800 hover:text-[#A67C00]">{user.fullName}</span>
                              <span className="mt-1 block text-[10px] text-slate-400">{user.email}</span>
                              <span className="mt-1 block text-[10px] font-semibold text-slate-500">AC Code: {user.acCode ?? 'Pending'}</span>
                              <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#A67C00]"><Eye size={11} /> View Account</span>
                            </button>
                          </td>
                          <td className="px-5 py-4"><select value={draft.role} onChange={(event) => setUserDrafts({ ...userDrafts, [user.id]: { ...draft, role: event.target.value as User['role'] } })} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700"><option value="USER">User</option><option value="CUSTOMER">Customer</option><option value="AGENT">Agent</option><option value="ADMIN">Admin</option></select></td>
                          <td className="px-5 py-4"><select value={draft.activationStatus} onChange={(event) => setUserDrafts({ ...userDrafts, [user.id]: { ...draft, activationStatus: event.target.value as User['activationStatus'] } })} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700"><option value="UNPAID">Unpaid</option><option value="PENDING_APPROVAL">Pending</option><option value="APPROVED">Approved</option></select></td>
                          <td className="px-5 py-4"><input type="number" min="0" step="1" value={draft.tokenBalance} onChange={(event) => setUserDrafts({ ...userDrafts, [user.id]: { ...draft, tokenBalance: event.target.value } })} className="w-24 rounded-lg border border-slate-200 px-2.5 py-2 text-xs" /></td>
                          <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${user.hasInstallmentPlan ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-slate-100 text-slate-500'}`}>{user.hasInstallmentPlan ? 'Active plan' : 'No plan'}</span></td>
                          <td className="px-5 py-4 text-xs text-slate-500">{formatDate(user.createdAt)}</td>
                          <td className="px-5 py-4"><div className="flex items-center gap-2"><button type="button" disabled={busy || deletingUserId !== null} onClick={() => void saveUser(user)} className="rounded-lg bg-[#F5EBCC] px-3 py-2 text-[10px] font-bold text-[#A67C00] hover:bg-[#EDDCA8] disabled:opacity-50">Save changes</button>{user.role !== 'ADMIN' && <button type="button" disabled={deletingUserId !== null} onClick={() => void deleteUser(user)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-[10px] font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={12} />{deletingUserId === user.id ? 'Deleting…' : 'Delete'}</button>}</div></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {usersLoaded && !users.length && <QuietEmpty text="No member accounts have been created yet." />}
                {!usersLoaded && !users.length && <QuietEmpty text="Member accounts could not be loaded." />}
                {users.length > 0 && !registeredUsers.length && <QuietEmpty text="No members match that search." />}
              </div>
            </section>
            <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Active Running Accounts</h2>
                <p className="mt-1 text-xs text-slate-400">Accounts with an active installment plan, newest first.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[940px] text-left">
                  <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    <tr><th className="px-5 py-3">S/N</th><th className="px-5 py-3">Member</th><th className="px-5 py-3">AC Code</th><th className="px-5 py-3">Plan</th><th className="px-5 py-3">Joined</th><th className="px-5 py-3">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeUsers.map((user, index) => (
                      <tr key={user.id}>
                        <td className="px-5 py-4 text-xs font-bold text-slate-500">{index + 1}</td>
                        <td className="px-5 py-4"><span className="block text-xs font-bold text-slate-800">{user.fullName}</span><span className="mt-1 block text-[10px] text-slate-400">{user.email}</span></td>
                        <td className="px-5 py-4 text-xs font-semibold text-slate-700">{user.acCode ?? 'Pending'}</td>
                        <td className="px-5 py-4"><span className="rounded-full bg-[#F5EBCC] px-2.5 py-1 text-[10px] font-bold text-[#A67C00]">Active plan</span></td>
                        <td className="px-5 py-4 text-xs text-slate-500">{formatDate(user.createdAt)}</td>
                        <td className="px-5 py-4"><button type="button" onClick={() => setSelectedMember(user)} className="inline-flex items-center gap-1 rounded-lg bg-[#0B2545] px-3 py-2 text-[10px] font-bold text-white"><Eye size={12} /> View Account</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!activeUsers.length && <QuietEmpty text="No active running accounts." />}
              </div>
            </section>
            </div>
          )}

          {tab === 'Installments' && (
            <div className="space-y-6">
              <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-900">Member installment plans</h2>
                  <p className="mt-1 text-xs text-slate-400">Track repayment progress across active and completed plans.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left">
                    <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">S/N</th><th className="px-5 py-3">Member &amp; item</th><th className="px-5 py-3">Schedule</th><th className="px-5 py-3">Paid</th><th className="px-5 py-3">Progress</th><th className="px-5 py-3">Status</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {plans.map(({ plan, item, fullName, email }, index) => {
                        const percent = Math.min(100, Math.round(plan.amountRemittedNgn / plan.totalPriceNgn * 100))
                        return <tr key={plan.id}><td className="px-5 py-4 text-xs font-bold text-slate-500">{index + 1}</td><td className="px-5 py-4"><p className="text-xs font-bold text-slate-800">{fullName}</p><p className="mt-1 text-[10px] text-slate-400">{email}</p><p className="mt-1.5 text-[11px] text-slate-600">{item ? `${item.brand} ${item.model}` : 'Item unavailable'}</p></td><td className="px-5 py-4 text-xs text-slate-600">{plan.frequency.toLowerCase()} · {plan.totalPeriods} periods</td><td className="px-5 py-4 text-xs font-bold text-slate-800">{formatNaira(plan.amountRemittedNgn)} / {formatNaira(plan.totalPriceNgn)}</td><td className="px-5 py-4"><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#0B2545]" style={{ width: `${percent}%` }} /></div><span className="text-[10px] text-slate-500">{percent}%</span></div></td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${plan.status === 'ACTIVE' ? 'bg-[#F5EBCC] text-[#A67C00]' : 'bg-slate-100 text-slate-500'}`}>{plan.status}</span></td></tr>
                      })}
                    </tbody>
                  </table>
                  {!plans.length && <QuietEmpty text="Member installment plans will appear here." />}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Member payments</h2>
                    <p className="mt-1 text-xs text-slate-400">Each member's total paid and latest payment — updates as payments come in.</p>
                  </div>
                  <span className="rounded-full bg-[#F5EBCC] px-3 py-1 text-[10px] font-bold text-[#A67C00]">{plans.length} plan{plans.length === 1 ? '' : 's'}</span>
                </div>
                {(() => {
                  const byMember = new Map<string, { fullName: string; email: string; totalPaid: number; latestAmount: number | null; latestAt: Date | null; active: boolean }>()
                  for (const row of plans) {
                    const paid = Math.round(Number(row.plan.amountRemittedNgn ?? 0))
                    const createdAt = row.plan.createdAt ? safeDate(row.plan.createdAt) : null
                    const existing = byMember.get(row.plan.userId)
                    if (!existing) {
                      byMember.set(row.plan.userId, {
                        fullName: row.fullName ?? 'Member',
                        email: row.email ?? '',
                        totalPaid: paid,
                        latestAmount: paid,
                        latestAt: createdAt,
                        active: row.plan.status === 'ACTIVE',
                      })
                    } else {
                      existing.totalPaid += paid
                      if (createdAt && (!existing.latestAt || createdAt > existing.latestAt)) {
                        existing.latestAt = createdAt
                        existing.latestAmount = paid
                      }
                      if (row.plan.status === 'ACTIVE') existing.active = true
                    }
                  }
                  const members = [...byMember.entries()].sort((a, b) => b[1].totalPaid - a[1].totalPaid)
                  return members.length ? (
                    <div className="divide-y divide-slate-100">
                      {members.map(([userId, member]) => (
                        <div key={userId} className="flex flex-wrap items-center gap-3 py-3.5 first:pt-0 last:pb-0">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]">
                            <UserRound size={17} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">{member.fullName}</p>
                            <p className="mt-0.5 truncate text-xs text-slate-400">{member.email} · {member.active ? 'Active plan' : 'Completed'}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold text-slate-800">{formatNaira(member.totalPaid)} <span className="text-[10px] font-medium text-slate-400">total paid</span></p>
                            {member.latestAmount != null && member.latestAt && (
                              <p className="mt-0.5 text-[10px] text-slate-400">Latest: {formatNaira(member.latestAmount)} · {formatDate(member.latestAt.toISOString())}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <QuietEmpty text="Member payments will appear here as plans are funded." />
                })()}
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div><h2 className="text-sm font-semibold text-slate-900">Remittance review</h2><p className="mt-1 text-xs text-slate-400">Confirm submitted receipts to update the member’s progress.</p></div>
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-[10px] font-bold text-amber-700">{remittances.filter((entry) => entry.remittance.status === 'PENDING').length} pending</span>
                </div>
                {remittances.length ? (
                  <div className="space-y-4">
                    {remittances.map((entry) => (
                      <article key={entry.remittance.id} className="grid gap-4 rounded-xl border border-slate-100 p-4 md:grid-cols-[1fr_auto] md:items-center">
                        <div className="flex items-center gap-3">
                          <div>
                            <button type="button" onClick={() => setReceiptViewer({ path: entry.remittance.receiptUrl || '', title: `Remittance receipt · ${entry.fullName ?? 'Member'}` })} className="block cursor-zoom-in" aria-label="View full-size receipt">
                              <AuthenticatedImage path={entry.remittance.receiptUrl} token={token} alt={`Remittance receipt from ${entry.fullName ?? 'member'}`} className="h-20 w-24 rounded-lg border border-slate-100 bg-slate-50 object-contain" />
                            </button>
                            <button type="button" onClick={() => setReceiptViewer({ path: entry.remittance.receiptUrl || '', title: `Remittance receipt · ${entry.fullName ?? 'Member'}` })} className="mt-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50"><Eye size={11} className="mr-1 inline" /> View receipt</button>
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-800">{entry.fullName ?? 'Member'} · {entry.model || 'Unknown item'}</p>
                            <p className="mt-1.5 text-xs text-slate-500">{formatNaira(Number(entry.remittance.amountNgn ?? 0))} · {entry.remittance.createdAt ? formatDate(entry.remittance.createdAt) : 'Date pending'}</p>
                            <p className={`mt-2 text-[10px] font-bold ${entry.remittance.status === 'PENDING' ? 'text-amber-600' : 'text-[#A67C00]'}`}>{entry.remittance.status === 'PENDING' ? 'Awaiting confirmation' : 'Confirmed'}</p>
                            {(() => {
                              const unit = unitFor(entry.userId, entry.model)
                              const covered = unit ? Math.round(entry.remittance.amountNgn / unit) : null
                              return (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  {entry.remittance.tokenRequested && (
                                    <span className="rounded-full bg-[#F5EBCC] px-2.5 py-1 text-[10px] font-bold text-[#A67C00]">
                                      Token requested{covered ? ` · ${covered} installment${covered === 1 ? '' : 's'} covered` : ''}
                                    </span>
                                  )}
                                  {entry.remittance.status === 'CONFIRMED' && entry.remittance.tokenRequested && entry.remittance.issuedToken != null && (
                                    <span className="rounded-full bg-[#0B2545] px-2.5 py-1 text-[10px] font-bold text-white">
                                      {entry.remittance.issuedToken} token{entry.remittance.issuedToken === 1 ? '' : 's'} issued
                                    </span>
                                  )}
                                </div>
                              )
                            })()}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <button type="button" onClick={() => setReceiptViewer({ path: entry.remittance.receiptUrl || '', title: `Remittance receipt · ${entry.fullName ?? 'Member'}` })} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"><Eye size={14} className="mr-1 inline" /> View receipt</button>
                          {entry.remittance.status === 'PENDING' && <button disabled={busy} onClick={() => void confirmRemittance(entry)} className="rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#12335c] disabled:opacity-50"><Check size={14} className="mr-1 inline" /> Confirm payment</button>}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : <QuietEmpty text="There are no installment remittances to review." />}
              </section>
            </div>
          )}

          {tab === 'Settings' && (
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><Sparkles size={18} /></span>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Seasonal / Christmas Banner</h2>
                    <p className="mt-1 text-xs leading-5 text-slate-400">Control the festive greeting shown on the customer Overview.</p>
                  </div>
                </div>
                <form onSubmit={saveMarqueeSettings} className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-[#E5D9A8] bg-[#0B2545] px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-[#E3C05C]">Banner status</p>
                      <p className="mt-1 text-[10px] text-[#c8d4e6]">{marqueeLoaded ? marqueeConfig.enabled ? 'Active' : 'Hidden' : 'Unavailable'}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!marqueeLoaded || marqueeBusy}
                      onClick={() => setMarqueeConfig((current) => ({ ...current, enabled: !current.enabled }))}
                      aria-pressed={marqueeLoaded && marqueeConfig.enabled}
                      className={`relative h-7 w-12 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${marqueeLoaded && marqueeConfig.enabled ? 'bg-[#C9A227]' : 'bg-slate-500'}`}
                    >
                      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${marqueeLoaded && marqueeConfig.enabled ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Greeting text
                    <textarea
                      value={marqueeConfig.message}
                      onChange={(event) => setMarqueeConfig((current) => ({ ...current, message: event.target.value }))}
                      disabled={!marqueeLoaded || marqueeBusy}
                      required
                      maxLength={240}
                      rows={3}
                      className="form-control mt-2 resize-y"
                    />
                  </label>
                  {marqueeFeedback && (
                    <p
                      role="status"
                      className={`rounded-xl px-3 py-2 text-xs ${
                        marqueeFeedbackType === 'error'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {marqueeFeedback}
                    </p>
                  )}
                  <button disabled={!marqueeLoaded || marqueeBusy} className="primary-button">
                    <Save size={15} /> {marqueeBusy ? 'Saving…' : 'Save Banner Settings'}
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><FileText size={18} /></span>
                  <div><h2 className="text-base font-semibold text-slate-900">Terms &amp; Conditions</h2><p className="mt-1 text-xs leading-5 text-slate-400">Members see the latest version before signing in or creating an account.</p></div>
                </div>
                <p className="mb-4 line-clamp-5 whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
                  {terms || 'No agreement has been added yet.'}
                </p>
                <button type="button" onClick={() => setTermsEditorOpen(true)} className="primary-button">
                  <FileText size={15} /> Update Terms &amp; Conditions
                </button>
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><Banknote size={18} /></span>
                  <div><h2 className="text-base font-semibold text-slate-900">Activation bank account</h2><p className="mt-1 text-xs leading-5 text-slate-400">These details are shown on the ₦2,000 activation card.</p></div>
                </div>
                <form onSubmit={saveBank} className="space-y-4">
                  <DraftField label="Bank name" value={bank.bankName} onChange={(value) => setBank({ ...bank, bankName: value })} placeholder="Bank name" />
                  <DraftField label="Account name" value={bank.accountName} onChange={(value) => setBank({ ...bank, accountName: value })} placeholder="Account holder" />
                  <DraftField label="Account number" value={bank.accountNumber} onChange={(value) => setBank({ ...bank, accountNumber: value })} placeholder="0123456789" />
                  <p className="text-[11px] text-slate-400">Account number must contain exactly 10 digits.</p>
                  <button disabled={busy} className="primary-button"><Save size={15} /> {busy ? 'Saving…' : 'Save bank details'}</button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
                <div className="mb-5 flex items-start gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#F5EBCC] text-[#A67C00]"><KeyRound size={18} /></span>
                  <div><h2 className="text-base font-semibold text-slate-900">Change dashboard password</h2><p className="mt-1 text-xs leading-5 text-slate-400">Update the password used to sign in to this admin dashboard.</p></div>
                </div>
                <form onSubmit={changePassword} className="space-y-4">
                  <label className="block text-xs font-semibold text-slate-600">
                    Current password
                    <PasswordInput value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" required className="mt-2" />
                  </label>
                  <label className="block text-xs font-semibold text-slate-600">
                    New password
                    <PasswordInput value={newPassword} onChange={setNewPassword} autoComplete="new-password" required minLength={8} className="mt-2" />
                    <span className="mt-1 block text-[10px] font-normal text-slate-400">At least 8 characters.</span>
                  </label>
                  <label className="block text-xs font-semibold text-slate-600">
                    Confirm new password
                    <PasswordInput value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" required minLength={8} className="mt-2" />
                  </label>
                  <button disabled={busy} className="primary-button"><KeyRound size={15} /> {busy ? 'Saving…' : 'Change password'}</button>
                </form>
              </section>
            </div>
          )}
        </div>
      </main>

      {selectedPlanRequest && (
        <AdminModal title="Plan request receipt" onClose={() => setSelectedPlanRequest(null)}>
          <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
            <AuthenticatedImage
              path={selectedPlanRequest.request.receiptUrl}
              token={token}
              alt={`First installment receipt from ${selectedPlanRequest.fullName}`}
              className="min-h-64 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain"
            />
            <div className="space-y-4">
              <AdminDetailSection
                title={selectedPlanRequest.item ? `${selectedPlanRequest.item.brand} ${selectedPlanRequest.item.model}` : 'Installment plan request'}
                fields={[
                  { label: 'Customer', value: selectedPlanRequest.fullName },
                  { label: 'Email', value: selectedPlanRequest.email },
                  { label: 'Schedule', value: `${selectedPlanRequest.request.frequency} · ${selectedPlanRequest.request.totalPeriods} payments` },
                  { label: 'Total payable balance', value: formatNaira(selectedPlanRequest.request.totalPriceNgn) },
                  { label: 'First installment paid', value: formatNaira(selectedPlanRequest.request.amountPerPeriodNgn) },
                  { label: 'Sender', value: selectedPlanRequest.request.senderName },
                  { label: 'Reference', value: selectedPlanRequest.request.paymentReference },
                  { label: 'Delivery recipient', value: selectedPlanRequest.request.deliveryName || 'Not provided' },
                  { label: 'Delivery phone', value: selectedPlanRequest.request.deliveryPhone || 'Not provided' },
                  { label: 'Delivery address', value: selectedPlanRequest.request.deliveryAddress || 'Not provided' },
                  { label: 'Agent code', value: selectedPlanRequest.agentMarketerCode ?? '0000' },
                  { label: 'Submitted', value: formatDate(selectedPlanRequest.request.createdAt) },
                ]}
              />
              {selectedPlanRequest.request.status === 'PENDING' ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button type="button" disabled={busy} onClick={() => void reviewPlanRequest(selectedPlanRequest, 'REJECTED')} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 disabled:opacity-50">Reject request</button>
                  <button type="button" disabled={busy} onClick={() => void reviewPlanRequest(selectedPlanRequest, 'APPROVED')} className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white disabled:opacity-50"><Check size={14} className="mr-1 inline" /> Accept &amp; Fund</button>
                </div>
              ) : <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">This plan request has already been reviewed.</p>}
            </div>
          </div>
        </AdminModal>
      )}

      {selectedMonthlyPayment && (
        <AdminModal title="Monthly remittance details" onClose={() => setSelectedMonthlyPayment(null)}>
          <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
            <AuthenticatedImage
              path={selectedMonthlyPayment.receiptUrl}
              token={token}
              alt={`Monthly payment receipt from ${selectedMonthlyPayment.fullName}`}
              className="min-h-64 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain"
            />
            <div className="space-y-4">
              <AdminDetailSection
                title="Member and payment"
                fields={[
                  { label: 'Member', value: selectedMonthlyPayment.fullName },
                  { label: 'Email', value: selectedMonthlyPayment.email },
                  { label: 'Amount', value: formatNaira(selectedMonthlyPayment.amountNgn) },
                  { label: 'Sender name', value: selectedMonthlyPayment.senderName },
                  { label: 'Payment reference', value: selectedMonthlyPayment.paymentReference },
                  { label: 'Submitted', value: formatDate(selectedMonthlyPayment.createdAt) },
                  { label: 'Status', value: selectedMonthlyPayment.status },
                ]}
              />
              {selectedMonthlyPayment.status === 'PENDING' ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button type="button" disabled={busy} onClick={() => void reviewMonthlyPayment(selectedMonthlyPayment, 'REJECTED')} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 disabled:opacity-50">Reject receipt</button>
                  <button type="button" disabled={busy} onClick={() => void reviewMonthlyPayment(selectedMonthlyPayment, 'APPROVED')} className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white disabled:opacity-50"><Check size={14} className="mr-1 inline" /> Approve &amp; restore access</button>
                </div>
              ) : <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">This monthly payment has already been reviewed.</p>}
            </div>
          </div>
        </AdminModal>
      )}

      {selectedPayment && (
        <AdminModal title="Activation payment details" onClose={() => setSelectedPayment(null)}>
          <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
            <AuthenticatedImage
              path={selectedPayment.receiptUrl}
              token={token}
              alt={`Activation receipt from ${selectedPayment.fullName}`}
              className="min-h-64 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain"
            />
            <div className="space-y-4">
              <AdminDetailSection
                title="Member and payment"
                fields={[
                  { label: 'Member', value: selectedPayment.fullName },
                  { label: 'Email', value: selectedPayment.email },
                  { label: 'Amount', value: formatNaira(selectedPayment.amountNgn) },
                  { label: 'Sender name', value: selectedPayment.senderName },
                  { label: 'Payment reference', value: selectedPayment.paymentReference },
                  { label: 'Submitted', value: formatDate(selectedPayment.createdAt) },
                  { label: 'Status', value: selectedPayment.status === 'APPROVED' ? 'Confirmed' : selectedPayment.status },
                ]}
              />
              {selectedPayment.status === 'PENDING' ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewActivation(selectedPayment, 'REJECTED')}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Reject receipt
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewActivation(selectedPayment, 'APPROVED')}
                    className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#12335c] disabled:opacity-50"
                  >
                    <Check size={14} className="mr-1 inline" /> Confirm payment &amp; activate
                  </button>
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500">
                  This payment has already been reviewed.
                  {selectedPayment.reviewedAt ? ` Reviewed ${formatDate(selectedPayment.reviewedAt)}.` : ''}
                </p>
              )}
            </div>
          </div>
        </AdminModal>
      )}

      {selectedTokenPayment && (
        <AdminModal title="Token payment details" onClose={() => setSelectedTokenPayment(null)}>
          <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
            <AuthenticatedImage
              path={selectedTokenPayment.receiptUrl}
              token={token}
              alt={`Token payment receipt from ${selectedTokenPayment.fullName}`}
              className="min-h-64 w-full rounded-xl border border-slate-100 bg-slate-50 object-contain"
            />
            <div className="space-y-4">
              <AdminDetailSection
                title="Member and payment"
                fields={[
                  { label: 'Member', value: selectedTokenPayment.fullName },
                  { label: 'Email', value: selectedTokenPayment.email },
                  { label: 'Plan', value: selectedTokenPayment.planName },
                  { label: 'Token amount', value: selectedTokenPayment.tokensPurchased.toLocaleString('en-NG') },
                  { label: 'Payment amount', value: formatNaira(selectedTokenPayment.amountNgn) },
                  { label: 'Sender name', value: selectedTokenPayment.senderName },
                  { label: 'Payment reference', value: selectedTokenPayment.paymentReference },
                  { label: 'Submitted', value: formatDate(selectedTokenPayment.createdAt) },
                  { label: 'Status', value: selectedTokenPayment.status === 'APPROVED' ? 'Confirmed' : selectedTokenPayment.status },
                ]}
              />
              {selectedTokenPayment.status === 'PENDING' ? (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewTokenPayment(selectedTokenPayment, 'REJECTED')}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Reject receipt
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reviewTokenPayment(selectedTokenPayment, 'APPROVED')}
                    className="flex-1 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#12335c] disabled:opacity-50"
                  >
                    <Check size={14} className="mr-1 inline" /> Confirm &amp; credit {selectedTokenPayment.tokensPurchased} tokens
                  </button>
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500">
                  This payment has already been reviewed.
                  {selectedTokenPayment.reviewedAt ? ` Reviewed ${formatDate(selectedTokenPayment.reviewedAt)}.` : ''}
                </p>
              )}
            </div>
          </div>
        </AdminModal>
      )}

      {receiptViewer && (
        <AdminModal title={receiptViewer.title} onClose={() => setReceiptViewer(null)}>
          {receiptViewer.path ? (
            <AuthenticatedImage
              path={receiptViewer.path}
              token={token}
              alt={receiptViewer.title}
              className="max-h-[70vh] w-full rounded-xl border border-slate-100 bg-slate-50 object-contain"
            />
          ) : (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">No receipt file was attached to this payment.</p>
          )}
        </AdminModal>
      )}

      {selectedMember && (
        <AdminModal title="Member profile" onClose={() => setSelectedMember(null)}>
          <div className="space-y-5">
            <AdminDetailSection
              title="Account"
              fields={[
                { label: 'Full name', value: selectedMember.fullName },
                { label: 'Email', value: selectedMember.email },
                { label: 'Username', value: selectedMember.username || 'Not set' },
                { label: 'Account ID', value: selectedMember.id },
                { label: 'AC Code', value: selectedMember.acCode ?? 'Pending' },
                { label: 'Role', value: selectedMember.role },
                { label: 'Activation status', value: selectedMember.activationStatus },
                { label: 'Special account unlock', value: selectedMember.specialAccountUnlocked ? 'Unlocked' : 'Locked' },
                { label: 'Token wallet balance', value: selectedMember.tokenBalance.toLocaleString('en-NG') },
                { label: 'Special account balance', value: selectedMember.specialAccountBalanceNgn.toLocaleString('en-NG') },
                { label: 'Joined', value: formatDate(selectedMember.createdAt) },
              ]}
            />
            {selectedMember.customerProfile ? (
              <>
                <AdminDetailSection
                  title="Personal details"
                  fields={[
                    { label: 'Gender', value: selectedMember.customerProfile.gender.replaceAll('_', ' ') },
                    { label: 'Date of birth', value: selectedMember.customerProfile.dateOfBirth },
                    { label: 'Phone number', value: selectedMember.customerProfile.phoneNumber },
                    { label: 'Residential address', value: selectedMember.customerProfile.residentialAddress },
                    { label: 'State of origin', value: selectedMember.customerProfile.stateOfOrigin },
                    { label: 'Marital status', value: selectedMember.customerProfile.maritalStatus },
                  ]}
                />
                <AdminDetailSection
                  title="Next of kin"
                  fields={[
                    { label: 'Name', value: selectedMember.customerProfile.nextOfKinName },
                    { label: 'Phone number', value: selectedMember.customerProfile.nextOfKinPhone },
                    { label: 'Relationship', value: selectedMember.customerProfile.nextOfKinRelationship },
                  ]}
                />
                <AdminDetailSection
                  title="Bank and referral details"
                  fields={[
                    { label: 'Account name', value: selectedMember.customerProfile.bankAccountName },
                    { label: 'Bank name', value: selectedMember.customerProfile.bankName },
                    { label: 'Account number', value: selectedMember.customerProfile.bankAccountNumber },
                    { label: 'Agent/Marketer code', value: selectedMember.customerProfile.agentMarketerCode },
                  ]}
                />
              </>
            ) : (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                This legacy account has no additional registration profile.
              </p>
            )}
            <section className="rounded-xl border border-slate-100 p-4">
              <h3 className="text-sm font-semibold text-slate-900">Plans and activity</h3>
              {selectedMemberPlans.length ? (
                <div className="mt-3 space-y-3">
                  {selectedMemberPlans.map((row) => (
                    <div key={row.plan.id} className="rounded-xl bg-slate-50 p-3">
                      <p className="text-xs font-bold text-slate-800">
                        {row.item ? `${row.item.brand} ${row.item.model}` : 'Installment plan'}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {row.plan.frequency.toLowerCase()} · {row.plan.periodsPaid} of {row.plan.totalPeriods} paid
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-slate-600">
                        {row.plan.status} · {formatNaira(row.plan.amountRemittedNgn)} of {formatNaira(row.plan.totalPriceNgn)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs leading-5 text-slate-500">No installment plan activity for this account.</p>
              )}
            </section>
          </div>
        </AdminModal>
      )}

      {selectedCatalogItem && (
        <AdminModal title="Catalog item details" onClose={() => setSelectedCatalogItem(null)}>
          <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
            <div className="flex min-h-56 items-center justify-center overflow-hidden rounded-xl bg-slate-50 p-4">
              {typeof selectedCatalogItem.imageUrl === 'string' && selectedCatalogItem.imageUrl ? (
                <CatalogImage
                  path={selectedCatalogItem.imageUrl}
                  token={token}
                  alt={`${catalogText(selectedCatalogItem.brand, '')} ${catalogText(selectedCatalogItem.model, '')}`.trim()}
                  className="max-h-80 w-full object-contain"
                />
              ) : (
                <Package size={36} className="text-slate-300" />
              )}
            </div>
            <div className="space-y-4">
              <AdminDetailSection
                title={`${catalogText(selectedCatalogItem.brand, '')} ${catalogText(selectedCatalogItem.model, '')}`.trim() || 'Catalog item'}
                fields={[
                  { label: 'Category', value: catalogText(selectedCatalogItem.category) },
                  { label: 'Size', value: catalogText(selectedCatalogItem.inchesOrSize) },
                  { label: 'Color / variant', value: catalogText(selectedCatalogItem.color) },
                  { label: 'Selectable options', value: Array.isArray(selectedCatalogItem.sizeOptions) ? selectedCatalogItem.sizeOptions.filter((option): option is string => typeof option === 'string').join(', ') || '—' : '—' },
                  { label: 'Condition', value: catalogText(selectedCatalogItem.condition) },
                  { label: 'Price', value: catalogAmount(selectedCatalogItem.priceNgn) },
                  { label: 'Availability', value: selectedCatalogItem.inStock === true ? 'In stock' : 'Unavailable' },
                  { label: 'Added', value: catalogDate(selectedCatalogItem.createdAt) },
                ]}
              />
              <section className="rounded-xl border border-slate-100 p-4">
                <h3 className="text-xs font-bold text-slate-800">Description</h3>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{catalogText(selectedCatalogItem.description)}</p>
              </section>
              <section className="rounded-xl border border-slate-100 p-4">
                <h3 className="text-xs font-bold text-slate-800">Specifications</h3>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{catalogText(selectedCatalogItem.specs)}</p>
              </section>
            </div>
          </div>
          <section className="mt-5 rounded-xl border border-slate-100 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-slate-800">Installment history for this item</h3>
              <span className="text-[10px] text-slate-400">{selectedItemPlans.length} plan(s)</span>
            </div>
            {selectedItemPlans.length ? (
              <div className="space-y-2">
                {selectedItemPlans.map((row, index) => {
                  const plan = row?.plan
                  if (!plan || typeof plan !== 'object') return null
                  const frequency = catalogText(plan.frequency, '').toLowerCase()
                  return (
                    <div key={catalogText(plan.id, String(index))} className="grid gap-2 rounded-lg bg-slate-50 px-3 py-3 text-xs sm:grid-cols-[1fr_auto_auto] sm:items-center">
                      <div>
                        <p className="font-semibold text-slate-800">{catalogText(row.fullName)}</p>
                        <p className="mt-0.5 text-[10px] text-slate-400">{catalogText(row.email)} · {catalogDate(plan.createdAt)}</p>
                      </div>
                      <span className="text-slate-600">{frequency || 'Plan'} · {catalogText(plan.totalPeriods)} periods</span>
                      <span className="font-semibold text-slate-700">{catalogAmount(plan.amountRemittedNgn)} / {catalogAmount(plan.totalPriceNgn)} · {catalogText(plan.status)}</span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No installment plans have been created for this item yet.</p>
            )}
          </section>
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                const item = selectedCatalogItem
                setSelectedCatalogItem(null)
                editCatalog(item)
              }}
              className="primary-button"
            >
              <Save size={15} /> Edit catalog item
            </button>
          </div>
        </AdminModal>
      )}

      {termsEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-terms-title"
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
              <div>
                <h2 id="admin-terms-title" className="text-lg font-semibold text-slate-950">
                  Update Terms &amp; Conditions
                </h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Saved text is served immediately by GET /api/settings/terms for future sign-ins and registrations.
                </p>
              </div>
              <button type="button" onClick={() => setTermsEditorOpen(false)} aria-label="Close terms editor" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X size={19} />
              </button>
            </header>
            <form onSubmit={saveTerms} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto p-5 sm:p-7">
                <label className="block text-xs font-semibold text-slate-700">
                  Agreement text
                  <textarea
                    required
                    minLength={10}
                    maxLength={20000}
                    rows={20}
                    value={terms}
                    onChange={(event) => setTerms(event.target.value)}
                    className="form-control mt-2 min-h-[360px] resize-y whitespace-pre-wrap font-mono text-xs leading-6"
                    placeholder="Write the GST Agreement to Sell and Customer Declaration…"
                  />
                </label>
              </div>
              <footer className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
                <button type="button" onClick={() => setTermsEditorOpen(false)} className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50">
                  Cancel
                </button>
                <button disabled={busy} className="primary-button">
                  <Save size={15} /> {busy ? 'Saving…' : 'Save Agreement'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

function AdminModal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-7">
          <h2 className="text-base font-semibold text-slate-950">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close details" className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={19} />
          </button>
        </header>
        <div className="overflow-y-auto p-5 sm:p-7">{children}</div>
      </section>
    </div>
  )
}

function AdminDetailSection({
  title,
  fields,
}: {
  title: string
  fields: { label: string; value: string }[]
}) {
  return (
    <section className="rounded-xl border border-slate-100 p-4">
      <h3 className="mb-3 text-xs font-bold text-slate-800">{title}</h3>
      <dl className="grid gap-x-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.label} className="border-t border-slate-100 py-2.5 first:border-t-0">
            <dt className="text-[10px] font-medium text-slate-400">{field.label}</dt>
            <dd className="mt-1 break-words text-xs font-semibold text-slate-700">{field.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function MetricCard({
  icon: Icon,
  label,
  value,
  note,
  tone,
}: {
  icon: typeof Users
  label: string
  value: number
  note: string
  tone: 'green' | 'amber' | 'blue' | 'violet'
}) {
  const styles = {
    green: 'bg-[#F5EBCC] text-[#A67C00]',
    amber: 'bg-amber-50 text-amber-600',
    blue: 'bg-blue-50 text-blue-600',
    violet: 'bg-violet-50 text-violet-600',
  }
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        <span className={`grid h-9 w-9 place-items-center rounded-xl ${styles[tone]}`}><Icon size={17} /></span>
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">{value.toLocaleString('en-NG')}</p>
      <p className="mt-1.5 text-[11px] text-slate-400">{note}</p>
    </div>
  )
}

function InfoField({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 truncate text-xs font-semibold text-slate-700">{value}</p></div>
}

function QuietEmpty({ text }: { text: string }) {
  return <div className="px-4 py-10 text-center text-xs text-slate-400">{text}</div>
}

function DraftField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  inputMode,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  inputMode?: 'text' | 'decimal' | 'numeric'
}) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input required type={type} inputMode={inputMode} min={type === 'number' ? '1' : undefined} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="form-control mt-2" />
    </label>
  )
}
