export type UserRole = 'USER' | 'CUSTOMER' | 'AGENT' | 'ADMIN'
export type ActivationStatus = 'UNPAID' | 'PENDING_APPROVAL' | 'APPROVED'

export interface User {
  id: string
  fullName: string
  email: string
  username: string | null
  role: UserRole
  activationStatus: ActivationStatus
  tokenBalance: number
  agentCode?: string | null
  acCode?: string | null
  avatarUrl?: string | null
  commissionBalanceNgn?: number
  specialAccountUnlocked: boolean
  specialAccountBalanceNgn: number
  monthlyChargeDueAt?: string | null
  createdAt: string
}

export interface CustomerServiceContact {
  companyName: string
  phones: { label: string; number: string }[]
  email: { label: string; address: string }
}

export interface CustomerProfile {
  userId: string
  gender: string
  dateOfBirth: string
  phoneNumber: string
  residentialAddress: string
  stateOfOrigin: string
  maritalStatus: string
  nextOfKinName: string
  nextOfKinPhone: string
  nextOfKinRelationship: string
  bankAccountName: string
  bankName: string
  bankAccountNumber: string
  agentMarketerCode: string
}

export interface CatalogItem {
  id: string
  category: string
  brand: string
  model: string
  inchesOrSize: string
  condition: string
  priceNgn: number
  specs: string
  color: string | null
  description: string | null
  sizeOptions: string[]
  imageUrl: string | null
  inStock: boolean
  createdAt: string
}

export interface CartEntry {
  id: string
  item: CatalogItem
  selectedSize: string
  quantity: number
}

export interface BankDetails {
  bankName: string
  accountName: string
  accountNumber: string
}

export interface Remittance {
  id: string
  installmentPlanId: string
  amountNgn: number
  receiptUrl: string
  status: 'PENDING' | 'CONFIRMED'
  tokenRequested?: boolean
  issuedToken?: number | null
  createdAt: string
}

export interface SpecialAccountTransaction {
  id: string
  userId: string
  installmentRemittanceId: string
  amountNgn: number
  createdAt: string
}

export interface SpecialAccountPin {
  id: string
  pin: string
  assignedUserId: string | null
  redeemedByUserId: string | null
  redeemedAt: string | null
  revokedAt: string | null
  createdAt: string
  assignedUser: Pick<User, 'id' | 'fullName' | 'email'> | null
  redeemedByUser: Pick<User, 'id' | 'fullName' | 'email'> | null
}

export interface TokenPayment {
  id: string
  userId: string
  tokensPurchased: number
  amountNgn: number
  planName: string
  senderName: string
  paymentReference: string
  receiptUrl: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewedAt: string | null
  createdAt: string
}

export interface InstallmentPlan {
  id: string
  userId: string
  catalogItemId: string
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'
  totalPriceNgn: number
  totalPeriods: number
  amountPerPeriodNgn: number
  periodsPaid: number
  amountRemittedNgn: number
  status: 'ACTIVE' | 'COMPLETED'
  createdAt: string
  item: CatalogItem | null
  remittances: Remittance[]
}

export interface PlanRequest {
  id: string
  userId: string
  catalogItemId: string
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'
  totalPriceNgn: number
  totalPeriods: number
  amountPerPeriodNgn: number
  senderName: string
  paymentReference: string
  deliveryName: string
  deliveryPhone: string
  deliveryAddress: string
  receiptUrl: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewedAt: string | null
  createdAt: string
  item: CatalogItem
}

export interface ActivationPayment {
  id: string
  userId: string
  amountNgn: number
  senderName: string
  paymentReference: string
  receiptUrl: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewedAt: string | null
  createdAt: string
}

export type MonthlyPayment = ActivationPayment

export interface WithdrawalRequest {
  id: string
  userId: string
  type: 'ITEM' | 'CASH' | 'SPECIAL_ACCOUNT'
  catalogItemId: string | null
  item: CatalogItem | null
  amountNgn: number
  status: 'PENDING' | 'RELEASED' | 'REJECTED'
  reviewedAt: string | null
  createdAt: string
}

export interface ItemClaim {
  id: string
  planId: string
  userId: string
  catalogItemId: string
  status: 'CLAIM_REQUESTED' | 'CLAIMED' | 'REJECTED'
  requestedAt: string
  reviewedAt: string | null
  createdAt: string
}

export interface AppNotification {
  id: string
  title: string
  body: string
  readAt: string | null
  createdAt: string
}
