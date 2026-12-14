import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import bcrypt from 'bcryptjs'
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm'
import { Router, type Request, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import {
  createToken,
  requireAdminAuth,
  requireApprovedAuth,
  requireAuth,
} from './auth.js'
import { db } from './db/client.js'
import {
  activationPayments,
  agentCommissions,
  appSettings,
  catalogItems,
  customerProfiles,
  installmentPlans,
  installmentRemittances,
  monthlyPayments,
  planRequests,
  specialAccountPins,
  specialAccountTransactions,
  tokenPayments,
  tokenTransactions,
  users,
  withdrawalRequests,
} from './db/schema.js'
import { CUSTOMER_SERVICE_CONTACT } from './db/defaults.js'
import {
  calculateAgentPlanCommission,
  calculateInstallmentCredit,
  generateSpecialAccountPin,
  principalAmountPaid,
} from './specialAccount.js'

const router = Router()

function isFiftyTwoWeekPlan(frequency: string, totalPeriods: number): boolean {
  return frequency === 'WEEKLY' && totalPeriods === 52
}

function fiftyTwoWeekPaymentAmount(totalPriceNgn: number, periodIndex: number): number {
  if (periodIndex < 0 || periodIndex >= 52) return 0
  const baseAmountNgn = Math.floor(totalPriceNgn / 52)
  const extraNgnPeriods = totalPriceNgn % 52
  return baseAmountNgn + (periodIndex < extraNgnPeriods ? 1 : 0)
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

function findFiftyTwoWeekPaymentCount(totalPriceNgn: number, startPeriod: number, amountNgn: number): number | null {
  for (let start = startPeriod; start < 52; start++) {
    const count = countFiftyTwoWeekPayments(totalPriceNgn, start, amountNgn)
    if (count !== null) return count
  }
  return null
}

const uploadDirectory = resolve(process.cwd(), process.env.UPLOAD_DIR ?? './uploads')
const catalogImageDirectory = resolve(uploadDirectory, 'catalog')
mkdirSync(uploadDirectory, { recursive: true })
mkdirSync(catalogImageDirectory, { recursive: true })

const imageExtensions: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}
const imageStorage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const extension = imageExtensions[file.mimetype]
    callback(null, `${randomUUID()}${extension ?? extname(file.originalname)}`)
  },
})
const catalogImageStorage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, catalogImageDirectory),
  filename: (_req, file, callback) => {
    const extension = imageExtensions[file.mimetype]
    callback(null, `${randomUUID()}${extension ?? extname(file.originalname)}`)
  },
})
const receiptUpload = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!imageExtensions[file.mimetype]) {
      callback(new Error('Receipt must be a JPEG, PNG, or WebP image.'))
      return
    }
    callback(null, true)
  },
})
const catalogImageUpload = multer({
  storage: catalogImageStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!imageExtensions[file.mimetype]) {
      callback(new Error('Catalog image must be a JPEG, PNG, or WebP image.'))
      return
    }
    callback(null, true)
  },
})

const userPublicFields = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  username: users.username,
  role: users.role,
  activationStatus: users.activationStatus,
  tokenBalance: users.tokenBalance,
  agentCode: users.agentCode,
  acCode: users.acCode,
  avatarUrl: users.avatarUrl,
  commissionBalanceNgn: users.commissionBalanceNgn,
  specialAccountUnlocked: users.specialAccountUnlocked,
  specialAccountBalanceNgn: users.specialAccountBalanceNgn,
  monthlyChargeDueAt: users.monthlyChargeDueAt,
  createdAt: users.createdAt,
}

function routeParam(req: Request, name: string): string {
  const value = req.params[name]
  return typeof value === 'string' ? value : value?.[0] ?? ''
}

function settingContent(
  key: 'TERMS_AND_CONDITIONS' | 'ACTIVATION_BANK_DETAILS' | 'CUSTOMER_SERVICE_CONTACT',
) {
  return db.select().from(appSettings).where(eq(appSettings.key, key)).get()
}

async function updateSetting(
  key: 'TERMS_AND_CONDITIONS' | 'ACTIVATION_BANK_DETAILS',
  content: string,
  adminId: string,
) {
  await db
    .insert(appSettings)
    .values({
      id: randomUUID(),
      key,
      content,
      updatedAt: new Date(),
      updatedByAdminId: adminId,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        content,
        updatedAt: new Date(),
        updatedByAdminId: adminId,
      },
    })
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phoneNumber: z.string().trim().regex(/^\+?[0-9()\-\s]{8,20}$/),
  email: z.email().transform((email) => email.trim().toLowerCase()),
  residentialAddress: z.string().trim().min(5).max(300),
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .transform((username) => username.toLowerCase()),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  agentMarketerCode: z.string().optional(),
  accountType: z.enum(['CUSTOMER', 'AGENT']).default('CUSTOMER'),
  agentCode: z.string().regex(/^[0-9]{4,5}$/).optional(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
}).refine((data) => data.accountType !== 'CUSTOMER' || !data.agentCode, {
  path: ['agentCode'],
  message: 'Only agents may register an agent code.',
}).superRefine((data, context) => {
  const code = data.agentMarketerCode ?? ''
  const invalidCustomerCode = data.accountType === 'CUSTOMER' && !/^\d{4,5}$/.test(code)
  const invalidAgentCode = data.accountType === 'AGENT' &&
    code !== '' &&
    !/^\d{4,5}$/.test(code)
  if (invalidCustomerCode || invalidAgentCode) {
    context.addIssue({
      code: 'custom',
      path: ['agentMarketerCode'],
      message: 'Enter a valid Marketer / Agent Code.',
    })
  }
})

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(254).optional(),
  email: z.email().optional(),
  password: z.string().min(1).max(128),
}).refine((data) => Boolean(data.identifier || data.email), {
  path: ['identifier'],
  message: 'Enter your email address or username.',
})

const profileUpdateSchema = z.object({
  avatarUrl: z.union([z.url(), z.literal('')]).optional(),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  phoneNumber: z.string().trim().regex(/^\+?[0-9()\-\s]{8,20}$/).optional(),
  residentialAddress: z.string().trim().min(5).max(300).optional(),
  stateOfOrigin: z.string().trim().min(2).max(60).optional(),
  maritalStatus: z.enum(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED']).optional(),
  nextOfKinName: z.string().trim().min(2).max(100).optional(),
  nextOfKinPhone: z.string().trim().regex(/^\+?[0-9()\-\s]{8,20}$/).optional(),
  nextOfKinRelationship: z.string().trim().min(2).max(60).optional(),
  bankAccountName: z.string().trim().min(2).max(100).optional(),
  bankName: z.string().trim().min(2).max(100).optional(),
  bankAccountNumber: z.string().trim().regex(/^\d{10}$/).optional(),
}).refine((value) => Object.keys(value).length > 0)

router.post('/auth/register', async (req: Request, res: Response) => {
  const agentMarketerCode =
    typeof req.body?.agentMarketerCode === 'string'
      ? req.body.agentMarketerCode
      : ''
  const invalidCustomerCode = req.body?.accountType === 'CUSTOMER' &&
    !/^\d{4,5}$/.test(agentMarketerCode)
  const invalidAgentCode = req.body?.accountType === 'AGENT' &&
    agentMarketerCode !== '' &&
    !/^\d{4,5}$/.test(agentMarketerCode)
  if (invalidCustomerCode || invalidAgentCode) {
    res.status(400).json({
      error: 'Enter a valid Marketer / Agent Code.',
    })
    return
  }
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the registration details and make sure both password fields match.' })
    return
  }
  const { confirmPassword: _confirmPassword, ...registration } = parsed.data
  if (registration.agentMarketerCode && registration.agentMarketerCode !== '0000') {
    const [referringAgent] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.agentCode, registration.agentMarketerCode),
        eq(users.role, 'AGENT'),
      ))
    if (!referringAgent) {
      res.status(400).json({ error: 'Agent/Marketer Code is not registered.' })
      return
    }
  }
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.email, registration.email), eq(users.username, registration.username)))
  if (existing) {
    res.status(409).json({ error: 'An account with this email or username already exists.' })
    return
  }

  let allocatedAgentCode: string | null = null
  if (registration.accountType === 'AGENT') {
    if (registration.agentCode) {
      const [existingAgent] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.agentCode, registration.agentCode))
      if (existingAgent) {
        res.status(409).json({ error: 'That agent code is already assigned. Choose another code.' })
        return
      }
      allocatedAgentCode = registration.agentCode
    } else {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const candidate = String(10000 + Math.floor(Math.random() * 90000))
        const [existingAgent] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.agentCode, candidate))
        if (!existingAgent) {
          allocatedAgentCode = candidate
          break
        }
      }
      if (!allocatedAgentCode) {
        res.status(500).json({ error: 'Could not allocate a referral code. Please try again.' })
        return
      }
    }
  }

  const user = {
    id: randomUUID(),
    fullName: registration.fullName,
    email: registration.email,
    username: registration.username,
    passwordHash: await bcrypt.hash(registration.password, 12),
    role: registration.accountType === 'AGENT' ? 'AGENT' as const : 'CUSTOMER' as const,
    activationStatus: registration.accountType === 'AGENT' ? 'APPROVED' as const : 'UNPAID' as const,
    tokenBalance: 0,
    agentCode: allocatedAgentCode,
    acCode: `AC-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`,
    commissionBalanceNgn: 0,
    monthlyChargeDueAt: null,
    createdAt: new Date(),
  }
  const profile = {
    userId: user.id,
    gender: '',
    dateOfBirth: '',
    phoneNumber: registration.phoneNumber,
    residentialAddress: registration.residentialAddress,
    stateOfOrigin: '',
    maritalStatus: '',
    nextOfKinName: '',
    nextOfKinPhone: '',
    nextOfKinRelationship: '',
    bankAccountName: '',
    bankName: '',
    bankAccountNumber: '',
    agentMarketerCode: registration.agentMarketerCode ?? '',
  }
  await db.transaction((tx) => {
    tx.insert(users).values(user).run()
    tx.insert(customerProfiles).values(profile).run()
  })
  const { passwordHash: _passwordHash, ...safeUser } = user
  res.status(201).json({
    token: createToken({ userId: user.id, role: user.role }),
    user: safeUser,
  })
})

async function login(req: Request, res: Response, adminOnly: boolean) {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address and password.' })
    return
  }
  const identifier = (parsed.data.identifier ?? parsed.data.email ?? '').trim().toLowerCase()
  const [user] = await db
    .select()
    .from(users)
    .where(or(eq(users.email, identifier), eq(users.username, identifier)))
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    res.status(401).json({ error: 'Email/username or password is incorrect.' })
    return
  }
  if (adminOnly && user.role !== 'ADMIN') {
    res.status(403).json({ error: 'This account does not have administrator access.' })
    return
  }
  const { passwordHash: _passwordHash, ...safeUser } = user
  res.json({ token: createToken({ userId: user.id, role: user.role }), user: safeUser })
}

router.post('/auth/login', async (req: Request, res: Response) => login(req, res, false))
router.post('/admin/login', async (req: Request, res: Response) => login(req, res, true))
router.post('/auth/ensure-password-recovery-user', async (req: Request, res: Response) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your registered email address.' })
    return
  }
  const email = parsed.data.email.trim().toLowerCase()
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
  if (!user) {
    res.status(404).json({ error: 'No Fair Buy account uses that email address.' })
    return
  }
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) {
    res.status(500).json({ error: 'Password recovery is not configured.' })
    return
  }
  const baseUrl = supabaseUrl.replace(/\/+$/, '')
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  }
  const listResponse = await fetch(`${baseUrl}/auth/v1/admin/users?page=1&per_page=1000`, { headers })
  if (!listResponse.ok) {
    res.status(500).json({ error: 'The password recovery account could not be prepared.' })
    return
  }
  const authPayload = await listResponse.json() as { users?: { email?: string }[] }
  if (authPayload.users?.some((authUser) => authUser.email?.toLowerCase() === email)) {
    res.json({ ok: true })
    return
  }
  const createResponse = await fetch(`${baseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      password: randomUUID(),
      email_confirm: true,
    }),
  })
  if (!createResponse.ok) {
    const createPayload = await createResponse.json() as { code?: string; msg?: string }
    if (createPayload.code !== 'email_exists') {
      res.status(500).json({ error: 'The password recovery account could not be prepared.' })
      return
    }
  }
  res.json({ ok: true })
})
router.get('/auth/me', requireAuth, async (req: Request, res: Response) => {
  const [user] = await db.select(userPublicFields).from(users).where(eq(users.id, req.auth!.userId))
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' })
    return
  }
  const [profile] = await db
    .select()
    .from(customerProfiles)
    .where(eq(customerProfiles.userId, req.auth!.userId))
  res.json({ user, customerProfile: profile ?? null })
})

router.patch('/auth/profile', requireAuth, async (req: Request, res: Response) => {
  const parsed = profileUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the profile details and try again.' })
    return
  }
  const { avatarUrl, ...profileUpdates } = parsed.data
  const [profile] = Object.keys(profileUpdates).length > 0
    ? await db
      .update(customerProfiles)
      .set(profileUpdates)
      .where(eq(customerProfiles.userId, req.auth!.userId))
      .returning()
    : await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, req.auth!.userId))
  if (!profile) {
    res.status(404).json({ error: 'Customer profile not found.' })
    return
  }
  if (avatarUrl !== undefined) {
    const [user] = await db
      .update(users)
      .set({ avatarUrl: avatarUrl || null })
      .where(eq(users.id, req.auth!.userId))
      .returning(userPublicFields)
    res.json({ customerProfile: profile, user })
    return
  }
  res.json({ customerProfile: profile })
})

router.post('/auth/change-password', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your current password and a new password of at least 8 characters.' })
    return
  }
  const [user] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, req.auth!.userId))
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    res.status(401).json({ error: 'Your current password is incorrect.' })
    return
  }
  try {
    await db
      .update(users)
      .set({ passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) })
      .where(eq(users.id, req.auth!.userId))
  } catch {
    res.status(500).json({ error: 'Your password could not be changed. Please try again.' })
    return
  }
  res.json({ ok: true })
})

router.post('/auth/reset-password', async (req: Request, res: Response) => {
  const accessToken = req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const parsed = z.object({ newPassword: z.string().min(8).max(128) }).safeParse(req.body)
  if (!accessToken || !parsed.success) {
    res.status(400).json({ error: 'The password recovery session or new password is invalid.' })
    return
  }
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    res.status(500).json({ error: 'Password recovery is not configured.' })
    return
  }
  const authResponse = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
    },
  })
  if (!authResponse.ok) {
    res.status(401).json({ error: 'The password recovery session has expired. Request a new link.' })
    return
  }
  const authPayload = await authResponse.json() as { email?: string }
  const email = authPayload.email?.trim().toLowerCase()
  if (!email) {
    res.status(401).json({ error: 'The password recovery session is invalid.' })
    return
  }
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
  if (!user) {
    res.status(404).json({ error: 'The Fair Buy account could not be found.' })
    return
  }
  await db
    .update(users)
    .set({ passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) })
    .where(eq(users.id, user.id))
  res.json({ ok: true })
})

router.get('/agent/summary', requireAuth, async (req: Request, res: Response) => {
  if (req.auth!.role !== 'AGENT') {
    res.status(403).json({ error: 'Agent dashboard access is required.' })
    return
  }
  const commissions = await db
    .select({
      id: agentCommissions.id,
      amountNgn: agentCommissions.amountNgn,
      createdAt: agentCommissions.createdAt,
      customerName: users.fullName,
    })
    .from(agentCommissions)
    .innerJoin(users, eq(users.id, agentCommissions.userId))
    .where(eq(agentCommissions.agentId, req.auth!.userId))
    .orderBy(desc(agentCommissions.createdAt))
  const [agent] = await db
    .select({
      agentCode: users.agentCode,
      commissionBalanceNgn: users.commissionBalanceNgn,
    })
    .from(users)
    .where(eq(users.id, req.auth!.userId))
  res.json({ ...agent, commissions })
})

router.get('/special-account', requireAuth, async (req: Request, res: Response) => {
  const [user] = await db
    .select({
      unlocked: users.specialAccountUnlocked,
      balanceNgn: users.specialAccountBalanceNgn,
    })
    .from(users)
    .where(eq(users.id, req.auth!.userId))
  if (!user) {
    res.status(404).json({ error: 'User account not found.' })
    return
  }
  if (!user.unlocked) {
    res.json({ unlocked: false, balanceNgn: 0, transactions: [] })
    return
  }
  const transactions = await db
    .select()
    .from(specialAccountTransactions)
    .where(eq(specialAccountTransactions.userId, req.auth!.userId))
    .orderBy(desc(specialAccountTransactions.createdAt))
  res.json({ unlocked: true, balanceNgn: user.balanceNgn, transactions })
})

router.post('/special-account/unlock', requireAuth, async (req: Request, res: Response) => {
  const parsed = z.object({
    pin: z.string().trim().toUpperCase().regex(
      /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/,
      'Enter a 6-character PIN containing letters and numbers.',
    ),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a 6-character PIN containing letters and numbers.' })
    return
  }
  const [user] = await db
    .select({ unlocked: users.specialAccountUnlocked })
    .from(users)
    .where(eq(users.id, req.auth!.userId))
  if (!user) {
    res.status(404).json({ error: 'User account not found.' })
    return
  }
  if (user.unlocked) {
    res.json({ unlocked: true })
    return
  }

  let unlocked = false
  await db.transaction((tx) => {
    const redeemed = tx.update(specialAccountPins)
      .set({
        redeemedByUserId: req.auth!.userId,
        redeemedAt: new Date(),
      })
      .where(and(
        eq(specialAccountPins.pin, parsed.data.pin),
        eq(specialAccountPins.assignedUserId, req.auth!.userId),
        isNull(specialAccountPins.redeemedAt),
        isNull(specialAccountPins.revokedAt),
      ))
      .returning({ id: specialAccountPins.id })
      .get()
    if (!redeemed) return
    tx.update(users)
      .set({ specialAccountUnlocked: true })
      .where(eq(users.id, req.auth!.userId))
      .run()
    unlocked = true
  })
  if (!unlocked) {
    res.status(400).json({ error: 'This PIN is invalid, revoked, already used, or assigned to another account.' })
    return
  }
  res.json({ unlocked: true })
})

const DEFAULT_TERMS_CONTENT = [
  'Agreement to Sell & Customer Declaration',
  '',
  '1. Gastine Supa Trade Limited (GST) agrees to reserve your selected item while you complete the agreed installment plan.',
  '2. The 5% service charge and your full payment schedule are shown before you confirm a plan.',
  '3. Confirmed remittances are recorded in your dashboard against your plan balance.',
  '4. Goods are released for inspection and collection within 14 days after your final payment.',
  '5. Your registration details are used to administer your Fair Buy account and orders.',
].join('\n')

router.get('/settings/terms', (_req: Request, res: Response) => {
  try {
    const setting = settingContent('TERMS_AND_CONDITIONS')
    if (!setting) {
      res.json({ content: DEFAULT_TERMS_CONTENT, updatedAt: null })
      return
    }
    res.json({ content: setting.content, updatedAt: setting.updatedAt })
  } catch (error) {
    console.error('GET /settings/terms failed:', error)
    res.json({ content: DEFAULT_TERMS_CONTENT, updatedAt: null })
  }
})

router.get('/settings/activation-bank', (_req: Request, res: Response) => {
  const setting = settingContent('ACTIVATION_BANK_DETAILS')
  if (!setting) {
    res.status(503).json({ error: 'Activation bank details are not configured yet.' })
    return
  }
  try {
    res.json(JSON.parse(setting.content) as unknown)
  } catch {
    res.status(503).json({ error: 'Activation bank details are misconfigured.' })
  }
})

router.get('/settings/contact', (_req: Request, res: Response) => {
  const setting = settingContent('CUSTOMER_SERVICE_CONTACT')
  res.json(setting ? JSON.parse(setting.content) as unknown : CUSTOMER_SERVICE_CONTACT)
})

router.get('/activations/mine', requireAuth, async (req: Request, res: Response) => {
  const payments = await db
    .select()
    .from(activationPayments)
    .where(eq(activationPayments.userId, req.auth!.userId))
    .orderBy(desc(activationPayments.createdAt))
  res.json({ payments })
})

router.post('/activations/submit', requireAuth, receiptUpload.single('receipt'), async (req: Request, res: Response) => {
  const parsed = z.object({
    senderName: z.string().trim().min(2).max(100),
    paymentReference: z.string().trim().min(3).max(100),
  }).safeParse(req.body)
  if (!parsed.success || !req.file) {
    res.status(400).json({ error: 'Enter the sender name and narration, and attach a receipt image.' })
    return
  }
  const [user] = await db.select().from(users).where(eq(users.id, req.auth!.userId))
  if (!user) {
    res.status(404).json({ error: 'User account not found.' })
    return
  }
  if (user.activationStatus === 'APPROVED') {
    res.status(409).json({ error: 'Your account is already active.' })
    return
  }
  if (user.activationStatus === 'PENDING_APPROVAL') {
    res.status(409).json({ error: 'Your activation receipt is already awaiting review.' })
    return
  }

  const payment = {
    id: randomUUID(),
    userId: user.id,
    amountNgn: 2000,
    senderName: parsed.data.senderName,
    paymentReference: parsed.data.paymentReference,
    receiptUrl: `/api/uploads/${req.file.filename}`,
    status: 'PENDING' as const,
    reviewedByAdminId: null,
    reviewedAt: null,
    createdAt: new Date(),
  }
  await db.transaction((tx) => {
    tx.insert(activationPayments).values(payment).run()
    tx.update(users)
      .set({ activationStatus: 'PENDING_APPROVAL' })
      .where(eq(users.id, user.id))
      .run()
  })
  res.status(201).json({ payment })
})

router.get('/monthly-payments/mine', requireAuth, async (req: Request, res: Response) => {
  const payments = await db
    .select()
    .from(monthlyPayments)
    .where(eq(monthlyPayments.userId, req.auth!.userId))
    .orderBy(desc(monthlyPayments.createdAt))
  res.json({ payments })
})

router.post('/monthly-payments/submit', requireAuth, receiptUpload.single('receipt'), async (req: Request, res: Response) => {
  const parsed = z.object({
    senderName: z.string().trim().min(2).max(100),
    paymentReference: z.string().trim().min(3).max(100),
  }).safeParse(req.body)
  if (!parsed.success || !req.file) {
    res.status(400).json({ error: 'Enter the sender name and narration, and attach a receipt image.' })
    return
  }
  const [user] = await db.select().from(users).where(eq(users.id, req.auth!.userId))
  if (!user || user.activationStatus !== 'APPROVED') {
    res.status(403).json({ error: 'Activate your account before submitting a monthly payment.' })
    return
  }
  if (!user.monthlyChargeDueAt || user.monthlyChargeDueAt > new Date()) {
    res.status(409).json({ error: 'Your monthly service charge is not due yet.' })
    return
  }
  const [pending] = await db
    .select({ id: monthlyPayments.id })
    .from(monthlyPayments)
    .where(and(
      eq(monthlyPayments.userId, user.id),
      eq(monthlyPayments.status, 'PENDING'),
    ))
  if (pending) {
    res.status(409).json({ error: 'Your monthly payment receipt is already awaiting Admin review.' })
    return
  }
  const payment = {
    id: randomUUID(),
    userId: user.id,
    amountNgn: 2000,
    senderName: parsed.data.senderName,
    paymentReference: parsed.data.paymentReference,
    receiptUrl: `/api/uploads/${req.file.filename}`,
    status: 'PENDING' as const,
    reviewedByAdminId: null,
    reviewedAt: null,
    createdAt: new Date(),
  }
  await db.insert(monthlyPayments).values(payment)
  res.status(201).json({ payment })
})

router.get('/uploads/:filename', requireAuth, async (req: Request, res: Response) => {
  const filename = routeParam(req, 'filename')
  if (!/^[\da-f-]{36}\.(jpg|png|webp)$/i.test(filename)) {
    res.status(404).json({ error: 'Receipt not found.' })
    return
  }
  const url = `/api/uploads/${filename}`
  const [activation] = await db
    .select({ userId: activationPayments.userId })
    .from(activationPayments)
    .where(eq(activationPayments.receiptUrl, url))
  const [remittance] = await db
    .select({ userId: installmentPlans.userId })
    .from(installmentRemittances)
    .innerJoin(installmentPlans, eq(installmentPlans.id, installmentRemittances.installmentPlanId))
    .where(eq(installmentRemittances.receiptUrl, url))
  const [tokenPayment] = await db
    .select({ userId: tokenPayments.userId })
    .from(tokenPayments)
    .where(eq(tokenPayments.receiptUrl, url))
  const [monthlyPayment] = await db
    .select({ userId: monthlyPayments.userId })
    .from(monthlyPayments)
    .where(eq(monthlyPayments.receiptUrl, url))
  const [planRequest] = await db
    .select({ userId: planRequests.userId })
    .from(planRequests)
    .where(eq(planRequests.receiptUrl, url))
  const ownerId = activation?.userId ?? remittance?.userId ?? tokenPayment?.userId ?? monthlyPayment?.userId ?? planRequest?.userId
  if (!ownerId || (req.auth?.role !== 'ADMIN' && req.auth?.userId !== ownerId)) {
    res.status(404).json({ error: 'Receipt not found.' })
    return
  }
  res.sendFile(resolve(uploadDirectory, filename))
})

router.get('/catalog', async (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined
  const items = category
    ? await db.select().from(catalogItems).where(eq(catalogItems.category, category)).orderBy(catalogItems.brand)
    : await db.select().from(catalogItems).orderBy(catalogItems.category, catalogItems.brand)
  res.json({ items })
})

router.get('/catalog/images/:filename', (req: Request, res: Response) => {
  const filename = routeParam(req, 'filename')
  if (!/^[\da-f-]{36}\.(jpg|png|webp)$/i.test(filename)) {
    res.status(404).json({ error: 'Catalog image not found.' })
    return
  }
  res.sendFile(resolve(catalogImageDirectory, filename))
})

const tokenPlans = [
  { id: 'starter', name: 'Starter', tokens: 10, amountNgn: 2000 },
  { id: 'plus', name: 'Plus', tokens: 30, amountNgn: 5000 },
  { id: 'pro', name: 'Pro', tokens: 75, amountNgn: 10000 },
]

router.get('/tokens/plans', requireAuth, (_req: Request, res: Response) => res.json({ plans: tokenPlans }))
router.get('/tokens/transactions', requireAuth, async (req: Request, res: Response) => {
  const transactions = await db
    .select()
    .from(tokenTransactions)
    .where(eq(tokenTransactions.userId, req.auth!.userId))
    .orderBy(desc(tokenTransactions.createdAt))
  res.json({ transactions })
})
router.get('/tokens/purchases', requireAuth, async (req: Request, res: Response) => {
  const payments = await db
    .select()
    .from(tokenPayments)
    .where(eq(tokenPayments.userId, req.auth!.userId))
    .orderBy(desc(tokenPayments.createdAt))
  res.json({ payments })
})
router.post('/tokens/purchase', requireApprovedAuth, receiptUpload.single('receipt'), async (req: Request, res: Response) => {
  const parsed = z.object({
    planId: z.enum(['starter', 'plus', 'pro']),
    senderName: z.string().trim().min(2).max(100),
    paymentReference: z.string().trim().min(2).max(100),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose a token plan and provide the sender name and payment reference.' })
    return
  }
  if (!req.file) {
    res.status(400).json({ error: 'Upload your payment receipt to submit the token purchase.' })
    return
  }
  const plan = tokenPlans.find((candidate) => candidate.id === parsed.data.planId)!
  const payment = {
    id: randomUUID(),
    userId: req.auth!.userId,
    tokensPurchased: plan.tokens,
    amountNgn: plan.amountNgn,
    planName: plan.name,
    senderName: parsed.data.senderName,
    paymentReference: parsed.data.paymentReference,
    receiptUrl: `/api/uploads/${req.file.filename}`,
    status: 'PENDING' as const,
    reviewedByAdminId: null,
    reviewedAt: null,
    createdAt: new Date(),
  }
  await db.insert(tokenPayments).values(payment)
  res.status(201).json({ payment })
})

router.get('/admin/token-purchases', requireAdminAuth, async (_req: Request, res: Response) => {
  const payments = await db
    .select({ payment: tokenPayments, fullName: users.fullName, email: users.email })
    .from(tokenPayments)
    .innerJoin(users, eq(users.id, tokenPayments.userId))
    .orderBy(desc(tokenPayments.createdAt))
  res.json({ payments })
})

router.patch('/admin/token-purchases/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose approve or reject for this token payment.' })
    return
  }
  const id = routeParam(req, 'id')
  const [payment] = await db.select().from(tokenPayments).where(eq(tokenPayments.id, id))
  if (!payment || payment.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending token payment not found.' })
    return
  }

  const reviewedAt = new Date()
  let reviewedPayment: typeof payment | undefined
  await db.transaction((tx) => {
    reviewedPayment = tx
      .update(tokenPayments)
      .set({
        status: parsed.data.decision,
        reviewedByAdminId: req.auth!.userId,
        reviewedAt,
      })
      .where(and(eq(tokenPayments.id, id), eq(tokenPayments.status, 'PENDING')))
      .returning()
      .get()
    if (!reviewedPayment || parsed.data.decision !== 'APPROVED') return

    tx.insert(tokenTransactions).values({
      id: randomUUID(),
      userId: payment.userId,
      tokensPurchased: payment.tokensPurchased,
      amountNgn: payment.amountNgn,
      planName: payment.planName,
      createdAt: reviewedAt,
    }).run()
    tx.update(users)
      .set({ tokenBalance: sql`${users.tokenBalance} + ${payment.tokensPurchased}` })
      .where(eq(users.id, payment.userId))
      .run()
  })
  if (!reviewedPayment) {
    res.status(409).json({ error: 'This token payment has already been reviewed.' })
    return
  }
  const [updatedUser] = await db.select().from(users).where(eq(users.id, payment.userId))
  if (!updatedUser) {
    res.status(404).json({ error: 'Payment was reviewed, but the member account could not be found.' })
    return
  }
  const { passwordHash: _passwordHash, ...safeUser } = updatedUser
  res.json({ payment: reviewedPayment, user: safeUser })
})

router.get('/admin/plan-requests', requireAdminAuth, async (_req: Request, res: Response) => {
  const requests = await db
    .select({
      request: planRequests,
      item: catalogItems,
      fullName: users.fullName,
      email: users.email,
      agentMarketerCode: customerProfiles.agentMarketerCode,
    })
    .from(planRequests)
    .innerJoin(catalogItems, eq(catalogItems.id, planRequests.catalogItemId))
    .innerJoin(users, eq(users.id, planRequests.userId))
    .leftJoin(customerProfiles, eq(customerProfiles.userId, users.id))
    .orderBy(desc(planRequests.createdAt))
  res.json({ requests })
})

router.patch('/admin/plan-requests/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose approve or reject for this plan request.' })
    return
  }
  const [request] = await db
    .select()
    .from(planRequests)
    .where(eq(planRequests.id, routeParam(req, 'id')))
  if (!request || request.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending plan request not found.' })
    return
  }
  const [item] = await db.select().from(catalogItems).where(eq(catalogItems.id, request.catalogItemId))
  if (parsed.data.decision === 'APPROVED' && (!item || !item.inStock)) {
    res.status(409).json({ error: 'This requested item is no longer available.' })
    return
  }
  const [profile] = await db
    .select({ agentMarketerCode: customerProfiles.agentMarketerCode })
    .from(customerProfiles)
    .where(eq(customerProfiles.userId, request.userId))
  const [agent] = profile?.agentMarketerCode && profile.agentMarketerCode !== '0000'
    ? await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.agentCode, profile.agentMarketerCode),
        eq(users.role, 'AGENT'),
      ))
    : []
  const reviewedAt = new Date()
  const planId = randomUUID()
  const firstRemittanceId = randomUUID()
  const principalPaidNgn = item
    ? principalAmountPaid(request.amountPerPeriodNgn, item.priceNgn, request.totalPriceNgn)
    : 0
  const commissionNgn = agent && item ? calculateAgentPlanCommission(principalPaidNgn) : 0
  let updated = false
  await db.transaction((tx) => {
    const changed = tx.update(planRequests)
      .set({
        status: parsed.data.decision,
        reviewedByAdminId: req.auth!.userId,
        reviewedAt,
      })
      .where(and(
        eq(planRequests.id, request.id),
        eq(planRequests.status, 'PENDING'),
      ))
      .returning({ id: planRequests.id })
      .get()
    if (!changed) return
    updated = true
    if (parsed.data.decision !== 'APPROVED' || !item) return
    tx.insert(installmentPlans).values({
      id: planId,
      userId: request.userId,
      catalogItemId: request.catalogItemId,
      frequency: request.frequency,
      totalPriceNgn: request.totalPriceNgn,
      totalPeriods: request.totalPeriods,
      amountPerPeriodNgn: request.amountPerPeriodNgn,
      periodsPaid: 1,
      amountRemittedNgn: request.amountPerPeriodNgn,
      status: request.totalPeriods === 1 ? 'COMPLETED' : 'ACTIVE',
      createdAt: reviewedAt,
    }).run()
    tx.insert(installmentRemittances).values({
      id: firstRemittanceId,
      installmentPlanId: planId,
      amountNgn: request.amountPerPeriodNgn,
      receiptUrl: request.receiptUrl,
      status: 'CONFIRMED',
      createdAt: reviewedAt,
    }).run()
    const specialAccountCreditNgn = calculateInstallmentCredit(principalPaidNgn)
    if (specialAccountCreditNgn > 0) {
      tx.insert(specialAccountTransactions).values({
        id: randomUUID(),
        userId: request.userId,
        installmentRemittanceId: firstRemittanceId,
        amountNgn: specialAccountCreditNgn,
        createdAt: reviewedAt,
      }).run()
      tx.update(users)
        .set({
          specialAccountBalanceNgn: sql`${users.specialAccountBalanceNgn} + ${specialAccountCreditNgn}`,
        })
        .where(eq(users.id, request.userId))
        .run()
    }
    if (agent && commissionNgn > 0) {
      tx.insert(agentCommissions).values({
        id: randomUUID(),
        agentId: agent.id,
        userId: request.userId,
        installmentRemittanceId: firstRemittanceId,
        amountNgn: commissionNgn,
        createdAt: reviewedAt,
      }).run()
      tx.update(users)
        .set({ commissionBalanceNgn: sql`${users.commissionBalanceNgn} + ${commissionNgn}` })
        .where(eq(users.id, agent.id))
        .run()
    }
  })
  if (!updated) {
    res.status(409).json({ error: 'This plan request has already been reviewed.' })
    return
  }
  res.json({ id: request.id, status: parsed.data.decision, planId: parsed.data.decision === 'APPROVED' ? planId : null })
})

router.get('/installments', requireAuth, async (req: Request, res: Response) => {
  const plans = await db
    .select({ plan: installmentPlans, item: catalogItems })
    .from(installmentPlans)
    .innerJoin(catalogItems, eq(installmentPlans.catalogItemId, catalogItems.id))
    .where(req.auth!.role === 'ADMIN' ? undefined : eq(installmentPlans.userId, req.auth!.userId))
    .orderBy(desc(installmentPlans.createdAt))
  const ids = plans.map(({ plan }) => plan.id)
  const remittances = ids.length
    ? await db.select().from(installmentRemittances).where(inArray(installmentRemittances.installmentPlanId, ids)).orderBy(desc(installmentRemittances.createdAt))
    : []
  res.json({ plans: plans.map(({ plan, item }) => ({ ...plan, item, remittances: remittances.filter((entry) => entry.installmentPlanId === plan.id) })) })
})

router.get('/plan-requests/mine', requireAuth, async (req: Request, res: Response) => {
  const requests = await db
    .select({ request: planRequests, item: catalogItems })
    .from(planRequests)
    .innerJoin(catalogItems, eq(catalogItems.id, planRequests.catalogItemId))
    .where(eq(planRequests.userId, req.auth!.userId))
    .orderBy(desc(planRequests.createdAt))
  res.json({ requests })
})

router.post('/plan-requests', requireApprovedAuth, receiptUpload.single('receipt'), async (req: Request, res: Response) => {
  const parsed = z.object({
    catalogItemId: z.uuid(),
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
    totalPeriods: z.coerce.number().int().min(1).max(365),
    senderName: z.string().trim().min(2).max(100),
    paymentReference: z.string().trim().min(2).max(100),
    deliveryName: z.string().trim().min(2).max(150),
    deliveryPhone: z.string().trim().min(7).max(30),
    deliveryAddress: z.string().trim().min(5).max(500),
  }).safeParse(req.body)
  const allowedPeriods = parsed.success
    ? parsed.data.frequency === 'DAILY'
      ? [365]
      : parsed.data.frequency === 'WEEKLY'
        ? [1, 3, 6, 12, 24, 52]
        : [3, 6, 12, 24]
    : []
  if (!parsed.success || !allowedPeriods.includes(parsed.data.totalPeriods)) {
    res.status(400).json({ error: 'Provide valid payment and delivery details, and choose a valid installment schedule.' })
    return
  }
  if (!req.file) {
    res.status(400).json({ error: 'Attach a receipt for the first installment payment.' })
    return
  }
  const [item] = await db.select().from(catalogItems).where(eq(catalogItems.id, parsed.data.catalogItemId))
  if (!item || !item.inStock) {
    res.status(404).json({ error: 'This item is unavailable.' })
    return
  }
  const totalPriceNgn = Math.ceil(item.priceNgn * 1.05)
  if (parsed.data.frequency === 'WEEKLY' && parsed.data.totalPeriods === 52 && totalPriceNgn < 52) {
    res.status(400).json({ error: 'The 52-week plan total must be at least ₦52 so every weekly payment is at least ₦1.' })
    return
  }
  const request = {
    id: randomUUID(),
    userId: req.auth!.userId,
    catalogItemId: item.id,
    frequency: parsed.data.frequency,
    totalPriceNgn,
    totalPeriods: parsed.data.totalPeriods,
    amountPerPeriodNgn: Math.ceil(totalPriceNgn / parsed.data.totalPeriods),
    senderName: parsed.data.senderName,
    paymentReference: parsed.data.paymentReference,
    deliveryName: parsed.data.deliveryName,
    deliveryPhone: parsed.data.deliveryPhone,
    deliveryAddress: parsed.data.deliveryAddress,
    receiptUrl: `/api/uploads/${req.file.filename}`,
    status: 'PENDING' as const,
    reviewedByAdminId: null,
    reviewedAt: null,
    createdAt: new Date(),
  }
  await db.insert(planRequests).values(request)
  res.status(201).json({ request: { ...request, item } })
})

router.post('/installments', requireApprovedAuth, (_req: Request, res: Response) => {
  res.status(410).json({ error: 'Submit a payment receipt with your plan request before a plan can be funded.' })
})

router.post('/installments/:id/remittances', requireApprovedAuth, receiptUpload.single('receipt'), async (req: Request, res: Response) => {
  const parsed = z.object({ amountNgn: z.coerce.number().int().positive() }).safeParse(req.body)
  if (!parsed.success || !req.file) {
    res.status(400).json({ error: 'Enter a valid remittance amount and attach a receipt image.' })
    return
  }
  const [plan] = await db.select().from(installmentPlans).where(eq(installmentPlans.id, routeParam(req, 'id')))
  if (!plan || (req.auth!.role !== 'ADMIN' && plan.userId !== req.auth!.userId)) {
    res.status(404).json({ error: 'Installment plan not found.' })
    return
  }
  if (plan.status !== 'ACTIVE') {
    res.status(409).json({ error: 'This installment plan is already complete.' })
    return
  }
  const [pending] = await db
    .select({ total: sql<number>`coalesce(sum(${installmentRemittances.amountNgn}), 0)`, count: sql<number>`count(*)` })
    .from(installmentRemittances)
    .where(and(eq(installmentRemittances.installmentPlanId, plan.id), eq(installmentRemittances.status, 'PENDING')))
  const fiftyTwoWeekPlan = isFiftyTwoWeekPlan(plan.frequency, plan.totalPeriods)
  const pendingPeriods = fiftyTwoWeekPlan && (pending?.total ?? 0) > 0
    ? countFiftyTwoWeekPayments(plan.totalPriceNgn, plan.periodsPaid, pending?.total ?? 0)
    : 0
  if (pendingPeriods === null) {
    res.status(409).json({ error: 'Pending payments do not match this plan’s weekly schedule.' })
    return
  }
  const nextPaymentIndex = plan.periodsPaid + pendingPeriods
  const expected = fiftyTwoWeekPlan
    ? fiftyTwoWeekPaymentAmount(plan.totalPriceNgn, nextPaymentIndex)
    : Math.min(plan.amountPerPeriodNgn, plan.totalPriceNgn - plan.amountRemittedNgn - (pending?.total ?? 0))
  const valid52WeekPayment = !fiftyTwoWeekPlan
    || countFiftyTwoWeekPayments(plan.totalPriceNgn, nextPaymentIndex, parsed.data.amountNgn) !== null
  if ((!fiftyTwoWeekPlan && parsed.data.amountNgn !== expected) || !valid52WeekPayment || expected <= 0) {
    res.status(400).json({ error: `The next remittance amount is ₦${Math.max(0, expected).toLocaleString('en-NG')}.` })
    return
  }
  const remittance = {
    id: randomUUID(),
    installmentPlanId: plan.id,
    amountNgn: parsed.data.amountNgn,
    receiptUrl: `/api/uploads/${req.file.filename}`,
    status: 'PENDING' as const,
    createdAt: new Date(),
  }
  await db.insert(installmentRemittances).values(remittance)
  res.status(201).json({ remittance })
})

router.get('/admin/special-account-pins', requireAdminAuth, async (_req: Request, res: Response) => {
  const [pins, members] = await Promise.all([
    db.select().from(specialAccountPins).orderBy(desc(specialAccountPins.createdAt)),
    db.select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
    }).from(users),
  ])
  const memberById = new Map(members.map((member) => [member.id, member]))
  res.json({
    pins: pins.map((pin) => ({
      ...pin,
      assignedUser: pin.assignedUserId ? memberById.get(pin.assignedUserId) ?? null : null,
      redeemedByUser: pin.redeemedByUserId ? memberById.get(pin.redeemedByUserId) ?? null : null,
    })),
  })
})

router.post('/admin/special-account-pins', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ userId: z.string().min(1) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a user account for this PIN.' })
    return
  }
  const [member] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, parsed.data.userId))
  if (!member || member.role === 'ADMIN') {
    res.status(404).json({ error: 'Select an existing non-admin user account.' })
    return
  }
  let createdPin: typeof specialAccountPins.$inferSelect | undefined
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [result] = await db
      .insert(specialAccountPins)
      .values({
        id: randomUUID(),
        pin: generateSpecialAccountPin(),
        assignedUserId: member.id,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning()
    if (result) {
      createdPin = result
      break
    }
  }
  if (!createdPin) {
    res.status(503).json({ error: 'A unique PIN could not be generated. Please try again.' })
    return
  }
  res.status(201).json({ pin: createdPin })
})

router.patch('/admin/special-account-pins/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.discriminatedUnion('action', [
    z.object({ action: z.literal('ASSIGN'), userId: z.string().min(1) }),
    z.object({ action: z.literal('REVOKE') }),
  ]).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose a user to assign the PIN or revoke it.' })
    return
  }
  const [existingPin] = await db
    .select()
    .from(specialAccountPins)
    .where(eq(specialAccountPins.id, routeParam(req, 'id')))
  if (!existingPin) {
    res.status(404).json({ error: 'Special Account PIN not found.' })
    return
  }
  if (existingPin.redeemedAt || existingPin.revokedAt) {
    res.status(409).json({ error: 'Only unused PINs can be assigned or revoked.' })
    return
  }

  let assignedUserId: string | null = null
  if (parsed.data.action === 'ASSIGN') {
    const [member] = await db
      .select({ id: users.id, role: users.role, specialAccountUnlocked: users.specialAccountUnlocked })
      .from(users)
      .where(eq(users.id, parsed.data.userId))
    if (!member || member.role === 'ADMIN') {
      res.status(404).json({ error: 'Select an existing non-admin user account.' })
      return
    }
    if (member.specialAccountUnlocked) {
      res.status(409).json({ error: 'This user has already unlocked their Special Account.' })
      return
    }
    assignedUserId = member.id
  }

  const update = parsed.data.action === 'REVOKE'
    ? { revokedAt: new Date() }
    : { assignedUserId }
  const [updatedPin] = await db
    .update(specialAccountPins)
    .set(update)
    .where(and(
      eq(specialAccountPins.id, existingPin.id),
      isNull(specialAccountPins.redeemedAt),
      isNull(specialAccountPins.revokedAt),
    ))
    .returning()
  if (!updatedPin) {
    res.status(409).json({ error: 'This PIN is no longer available to change.' })
    return
  }
  res.json({ pin: updatedPin })
})

router.get('/admin/overview', requireAdminAuth, async (_req: Request, res: Response) => {
  const [userCounts] = await db
    .select({
      totalUsers: sql<number>`count(*)`,
      pendingUsers: sql<number>`sum(case when ${users.activationStatus} = 'PENDING_APPROVAL' then 1 else 0 end)`,
      approvedUsers: sql<number>`sum(case when ${users.activationStatus} = 'APPROVED' then 1 else 0 end)`,
    })
    .from(users)
  const [pendingPayments] = await db.select({ count: sql<number>`count(*)` }).from(activationPayments).where(eq(activationPayments.status, 'PENDING'))
  const [pendingTokenPayments] = await db.select({ count: sql<number>`count(*)` }).from(tokenPayments).where(eq(tokenPayments.status, 'PENDING'))
  const [activePlans] = await db.select({ count: sql<number>`count(*)` }).from(installmentPlans).where(eq(installmentPlans.status, 'ACTIVE'))
  const [pendingRemittances] = await db.select({ count: sql<number>`count(*)` }).from(installmentRemittances).where(eq(installmentRemittances.status, 'PENDING'))
  res.json({
    ...userCounts,
    pendingPayments: pendingPayments.count,
    pendingTokenPayments: pendingTokenPayments.count,
    activePlans: activePlans.count,
    pendingRemittances: pendingRemittances.count,
  })
})

router.get('/admin/activations', requireAdminAuth, async (req: Request, res: Response) => {
  const status = req.query.status === 'APPROVED' || req.query.status === 'REJECTED' ? req.query.status : 'PENDING'
  const payments = await db
    .select({ payment: activationPayments, fullName: users.fullName, email: users.email })
    .from(activationPayments)
    .innerJoin(users, eq(users.id, activationPayments.userId))
    .where(eq(activationPayments.status, status))
    .orderBy(desc(activationPayments.createdAt))
  res.json({ payments })
})

router.patch('/admin/activations/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose approve or reject.' })
    return
  }
  const [payment] = await db.select().from(activationPayments).where(eq(activationPayments.id, routeParam(req, 'id')))
  if (!payment || payment.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending activation receipt not found.' })
    return
  }
  const firstMonthlyDueAt = new Date()
  firstMonthlyDueAt.setMonth(firstMonthlyDueAt.getMonth() + 1)
  let updated = false
  await db.transaction((tx) => {
    const changed = tx.update(activationPayments)
      .set({ status: parsed.data.decision, reviewedByAdminId: req.auth!.userId, reviewedAt: new Date() })
      .where(and(
        eq(activationPayments.id, payment.id),
        eq(activationPayments.status, 'PENDING'),
      ))
      .returning({ id: activationPayments.id })
      .get()
    if (!changed) return
    updated = true
    tx.update(users)
      .set({
        activationStatus: parsed.data.decision === 'APPROVED' ? 'APPROVED' : 'UNPAID',
        ...(parsed.data.decision === 'APPROVED'
          ? { monthlyChargeDueAt: firstMonthlyDueAt }
          : {}),
      })
      .where(eq(users.id, payment.userId))
      .run()
  })
  if (!updated) {
    res.status(409).json({ error: 'This activation receipt has already been reviewed.' })
    return
  }
  res.json({ id: payment.id, status: parsed.data.decision })
})

router.get('/admin/monthly-payments', requireAdminAuth, async (_req: Request, res: Response) => {
  const payments = await db
    .select({
      payment: monthlyPayments,
      fullName: users.fullName,
      email: users.email,
      customerProfile: customerProfiles,
    })
    .from(monthlyPayments)
    .innerJoin(users, eq(users.id, monthlyPayments.userId))
    .leftJoin(customerProfiles, eq(customerProfiles.userId, users.id))
    .orderBy(desc(monthlyPayments.createdAt))
  res.json({ payments })
})

router.patch('/admin/monthly-payments/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose approve or reject for this monthly payment.' })
    return
  }
  const [payment] = await db
    .select()
    .from(monthlyPayments)
    .where(eq(monthlyPayments.id, routeParam(req, 'id')))
  if (!payment || payment.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending monthly payment not found.' })
    return
  }
  const [user] = await db
    .select({ monthlyChargeDueAt: users.monthlyChargeDueAt })
    .from(users)
    .where(eq(users.id, payment.userId))
  if (!user) {
    res.status(404).json({ error: 'The account for this payment no longer exists.' })
    return
  }
  let nextDueAt: Date | null = null
  if (parsed.data.decision === 'APPROVED') {
    nextDueAt = user.monthlyChargeDueAt ? new Date(user.monthlyChargeDueAt) : new Date()
    if (nextDueAt < new Date()) nextDueAt = new Date()
    nextDueAt.setMonth(nextDueAt.getMonth() + 1)
  }
  const reviewedAt = new Date()
  let updated = false
  await db.transaction((tx) => {
    const changed = tx.update(monthlyPayments)
      .set({
        status: parsed.data.decision,
        reviewedByAdminId: req.auth!.userId,
        reviewedAt,
      })
      .where(and(
        eq(monthlyPayments.id, payment.id),
        eq(monthlyPayments.status, 'PENDING'),
      ))
      .returning({ id: monthlyPayments.id })
      .get()
    if (!changed) return
    updated = true
    if (nextDueAt) {
      tx.update(users)
        .set({ monthlyChargeDueAt: nextDueAt })
        .where(eq(users.id, payment.userId))
        .run()
    }
  })
  if (!updated) {
    res.status(409).json({ error: 'This monthly payment has already been reviewed.' })
    return
  }
  res.json({ id: payment.id, status: parsed.data.decision, monthlyChargeDueAt: nextDueAt })
})

router.get('/withdrawals/mine', requireAuth, async (req: Request, res: Response) => {
  const requests = await db
    .select()
    .from(withdrawalRequests)
    .where(eq(withdrawalRequests.userId, req.auth!.userId))
    .orderBy(desc(withdrawalRequests.createdAt))
  res.json({ requests })
})

router.post('/withdrawals', requireApprovedAuth, async (req: Request, res: Response) => {
  const parsed = z.object({
    type: z.enum(['ITEM', 'CASH']),
    amountNgn: z.number().int().positive().max(100_000_000),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose item or cash withdrawal and enter a valid amount.' })
    return
  }
  const request = {
    id: randomUUID(),
    userId: req.auth!.userId,
    type: parsed.data.type,
    amountNgn: parsed.data.amountNgn,
    status: 'PENDING' as const,
    reviewedByAdminId: null,
    reviewedAt: null,
    createdAt: new Date(),
  }
  await db.insert(withdrawalRequests).values(request)
  res.status(201).json({ request })
})

router.get('/admin/withdrawals', requireAdminAuth, async (_req: Request, res: Response) => {
  const requests = await db
    .select({
      request: withdrawalRequests,
      fullName: users.fullName,
      email: users.email,
      role: users.role,
      commissionBalanceNgn: users.commissionBalanceNgn,
      customerProfile: customerProfiles,
    })
    .from(withdrawalRequests)
    .innerJoin(users, eq(users.id, withdrawalRequests.userId))
    .leftJoin(customerProfiles, eq(customerProfiles.userId, users.id))
    .orderBy(desc(withdrawalRequests.createdAt))
  res.json({ requests })
})

router.patch('/admin/withdrawals/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.enum(['RELEASED', 'REJECTED']) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Choose release or reject for this withdrawal.' })
    return
  }
  const [request] = await db
    .select()
    .from(withdrawalRequests)
    .where(eq(withdrawalRequests.id, routeParam(req, 'id')))
  if (!request || request.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending withdrawal request not found.' })
    return
  }
  const [user] = await db.select().from(users).where(eq(users.id, request.userId))
  if (!user) {
    res.status(404).json({ error: 'The account for this withdrawal no longer exists.' })
    return
  }
  if (parsed.data.decision === 'RELEASED' && user.role === 'AGENT' &&
    user.commissionBalanceNgn < request.amountNgn) {
    res.status(409).json({ error: 'The agent commission balance is insufficient to release this amount.' })
    return
  }
  let updated = false
  try {
    await db.transaction((tx) => {
      const changed = tx.update(withdrawalRequests)
      .set({
        status: parsed.data.decision,
        reviewedByAdminId: req.auth!.userId,
        reviewedAt: new Date(),
      })
      .where(and(
        eq(withdrawalRequests.id, request.id),
        eq(withdrawalRequests.status, 'PENDING'),
      ))
      .returning({ id: withdrawalRequests.id })
      .get()
      if (!changed) return
      if (parsed.data.decision === 'RELEASED' && user.role === 'AGENT') {
        const debited = tx.update(users)
          .set({ commissionBalanceNgn: sql`${users.commissionBalanceNgn} - ${request.amountNgn}` })
          .where(and(
            eq(users.id, user.id),
            gte(users.commissionBalanceNgn, request.amountNgn),
          ))
          .returning({ id: users.id })
          .get()
        if (!debited) throw new Error('INSUFFICIENT_COMMISSION_BALANCE')
      }
      updated = true
    })
  } catch (issue) {
    if (issue instanceof Error && issue.message === 'INSUFFICIENT_COMMISSION_BALANCE') {
      res.status(409).json({ error: 'The agent commission balance is insufficient to release this amount.' })
      return
    }
    throw issue
  }
  if (!updated) {
    res.status(409).json({ error: 'This withdrawal request has already been reviewed.' })
    return
  }
  res.json({ id: request.id, status: parsed.data.decision })
})

router.get('/admin/users', requireAdminAuth, async (_req: Request, res: Response) => {
  const allUsers = await db
    .select({ ...userPublicFields, customerProfile: customerProfiles })
    .from(users)
    .leftJoin(customerProfiles, eq(users.id, customerProfiles.userId))
    .orderBy(desc(users.createdAt))
  res.json({ users: allUsers })
})

router.patch('/admin/users/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({
    tokenBalance: z.number().int().min(0).optional(),
    role: z.enum(['USER', 'CUSTOMER', 'AGENT', 'ADMIN']).optional(),
    activationStatus: z.enum(['UNPAID', 'PENDING_APPROVAL', 'APPROVED']).optional(),
  }).refine((value) => Object.keys(value).length > 0).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid role, activation status, or non-negative token balance.' })
    return
  }
  const userId = routeParam(req, 'id')
  if (userId === req.auth!.userId && parsed.data.role && parsed.data.role !== 'ADMIN') {
    res.status(400).json({ error: 'You cannot remove your own administrator access.' })
    return
  }
  const [updated] = await db.update(users).set(parsed.data).where(eq(users.id, userId)).returning(userPublicFields)
  if (!updated) {
    res.status(404).json({ error: 'User not found.' })
    return
  }
  res.json({ user: updated })
})

router.delete('/admin/users/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const userId = routeParam(req, 'id')
  if (userId === req.auth!.userId) {
    res.status(409).json({ error: 'You cannot delete your own administrator account.' })
    return
  }
  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
  if (!target) {
    res.status(404).json({ error: 'User not found.' })
    return
  }
  if (target.role === 'ADMIN') {
    res.status(409).json({ error: 'Administrator accounts cannot be deleted here.' })
    return
  }
  const [deleted] = await db
    .delete(users)
    .where(eq(users.id, userId))
    .returning({ id: users.id })
  if (!deleted) {
    res.status(404).json({ error: 'User not found.' })
    return
  }
  res.json({ deleted: true, id: deleted.id })
})

const catalogSchema = z.object({
  category: z.string().trim().min(2).max(60),
  brand: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(100),
  inchesOrSize: z.string().trim().min(1).max(60),
  condition: z.string().trim().min(2).max(60).default('NEW'),
  priceNgn: z.coerce.number().int().positive(),
  specs: z.string().trim().min(1).max(1000),
  imageUrl: z
    .string()
    .trim()
    .refine((value) =>
      /^\/api\/catalog\/images\/[\da-f-]{36}\.(jpg|png|webp)$/i.test(value) ||
      /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/\S+$/i.test(value),
    )
    .nullable()
    .optional(),
  inStock: z.preprocess(
    (value) => typeof value === 'string' ? value === 'true' : value,
    z.boolean(),
  ).default(true),
})

router.post('/admin/catalog', requireAdminAuth, catalogImageUpload.single('image'), async (req: Request, res: Response) => {
  const parsed = catalogSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid category, brand, model, size, price, and specifications.' })
    return
  }
  const item = {
    id: randomUUID(),
    ...parsed.data,
    imageUrl: req.file ? `/api/catalog/images/${req.file.filename}` : parsed.data.imageUrl ?? null,
    createdAt: new Date(),
  }
  await db.insert(catalogItems).values(item)
  res.status(201).json({ item })
})

router.patch('/admin/catalog/:id', requireAdminAuth, catalogImageUpload.single('image'), async (req: Request, res: Response) => {
  const parsed = catalogSchema.partial().safeParse(req.body)
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: 'Provide valid catalog fields to update.' })
    return
  }
  const [item] = await db
    .update(catalogItems)
    .set({
      ...parsed.data,
      ...(req.file ? { imageUrl: `/api/catalog/images/${req.file.filename}` } : {}),
    })
    .where(eq(catalogItems.id, routeParam(req, 'id')))
    .returning()
  if (!item) {
    res.status(404).json({ error: 'Catalog item not found.' })
    return
  }
  res.json({ item })
})

router.delete('/admin/catalog/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const itemId = routeParam(req, 'id')
  const [existingPlan] = await db.select({ id: installmentPlans.id }).from(installmentPlans).where(eq(installmentPlans.catalogItemId, itemId))
  if (existingPlan) {
    const [item] = await db.update(catalogItems).set({ inStock: false }).where(eq(catalogItems.id, itemId)).returning()
    if (!item) {
      res.status(404).json({ error: 'Catalog item not found.' })
      return
    }
    res.json({ item })
    return
  }
  const [deleted] = await db.delete(catalogItems).where(eq(catalogItems.id, itemId)).returning({ id: catalogItems.id })
  if (!deleted) {
    res.status(404).json({ error: 'Catalog item not found.' })
    return
  }
  res.json({ deleted: true })
})

router.get('/admin/installments', requireAdminAuth, async (_req: Request, res: Response) => {
  const plans = await db
    .select({ plan: installmentPlans, item: catalogItems, fullName: users.fullName, email: users.email })
    .from(installmentPlans)
    .innerJoin(catalogItems, eq(catalogItems.id, installmentPlans.catalogItemId))
    .innerJoin(users, eq(users.id, installmentPlans.userId))
    .orderBy(desc(installmentPlans.createdAt))
  const remittances = await db
    .select({ remittance: installmentRemittances, userId: installmentPlans.userId, fullName: users.fullName, model: catalogItems.model })
    .from(installmentRemittances)
    .innerJoin(installmentPlans, eq(installmentPlans.id, installmentRemittances.installmentPlanId))
    .innerJoin(users, eq(users.id, installmentPlans.userId))
    .innerJoin(catalogItems, eq(catalogItems.id, installmentPlans.catalogItemId))
    .orderBy(desc(installmentRemittances.createdAt))
  res.json({ plans, remittances })
})

router.patch('/admin/remittances/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ decision: z.literal('CONFIRMED') }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Only confirmation is supported for remittances.' })
    return
  }
  const [remittance] = await db.select().from(installmentRemittances).where(eq(installmentRemittances.id, routeParam(req, 'id')))
  if (!remittance || remittance.status !== 'PENDING') {
    res.status(404).json({ error: 'Pending remittance not found.' })
    return
  }
  const [plan] = await db.select().from(installmentPlans).where(eq(installmentPlans.id, remittance.installmentPlanId))
  if (!plan || plan.status !== 'ACTIVE') {
    res.status(409).json({ error: 'This installment plan is no longer active.' })
    return
  }
  const [item] = await db.select().from(catalogItems).where(eq(catalogItems.id, plan.catalogItemId))
  const amountRemittedNgn = plan.amountRemittedNgn + remittance.amountNgn
  const fiftyTwoWeekPlan = isFiftyTwoWeekPlan(plan.frequency, plan.totalPeriods)
  let periodsPaid: number
  if (fiftyTwoWeekPlan) {
    const periodsCovered = findFiftyTwoWeekPaymentCount(plan.totalPriceNgn, plan.periodsPaid, remittance.amountNgn)
    if (periodsCovered === null) {
      res.status(409).json({ error: 'Confirmed payment does not match the weekly installment schedule.' })
      return
    }
    periodsPaid = Math.min(plan.totalPeriods, plan.periodsPaid + periodsCovered)
  } else {
    periodsPaid = Math.min(plan.totalPeriods, Math.ceil(amountRemittedNgn / plan.amountPerPeriodNgn))
  }
  const principalPaidNgn = principalAmountPaid(
    remittance.amountNgn,
    item?.priceNgn,
    plan.totalPriceNgn,
  )
  const specialAccountCreditNgn = calculateInstallmentCredit(principalPaidNgn)
  let confirmed = false
  await db.transaction((tx) => {
    const changed = tx.update(installmentRemittances)
      .set({ status: 'CONFIRMED' })
      .where(and(
        eq(installmentRemittances.id, remittance.id),
        eq(installmentRemittances.status, 'PENDING'),
      ))
      .returning({ id: installmentRemittances.id })
      .get()
    if (!changed) return
    confirmed = true
    tx.update(installmentPlans)
      .set({
        amountRemittedNgn,
        periodsPaid,
        status: amountRemittedNgn >= plan.totalPriceNgn ? 'COMPLETED' : 'ACTIVE',
      })
      .where(eq(installmentPlans.id, plan.id))
      .run()
    if (specialAccountCreditNgn > 0) {
      tx.insert(specialAccountTransactions).values({
        id: randomUUID(),
        installmentRemittanceId: remittance.id,
        userId: plan.userId,
        amountNgn: specialAccountCreditNgn,
        createdAt: new Date(),
      }).run()
      tx.update(users)
        .set({
          specialAccountBalanceNgn: sql`${users.specialAccountBalanceNgn} + ${specialAccountCreditNgn}`,
        })
        .where(eq(users.id, plan.userId))
        .run()
    }
  })
  if (!confirmed) {
    res.status(409).json({ error: 'This remittance has already been confirmed.' })
    return
  }
  res.json({ id: remittance.id, status: 'CONFIRMED', amountRemittedNgn, periodsPaid })
})

router.get('/admin/settings', requireAdminAuth, (_req: Request, res: Response) => {
  const terms = settingContent('TERMS_AND_CONDITIONS')
  const bank = settingContent('ACTIVATION_BANK_DETAILS')
  res.json({ terms: terms?.content ?? '', bank: bank ? JSON.parse(bank.content) as unknown : null })
})

router.put('/admin/settings/terms', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({ content: z.string().trim().min(10).max(20000) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Terms and conditions must contain at least 10 characters.' })
    return
  }
  await updateSetting('TERMS_AND_CONDITIONS', parsed.data.content, req.auth!.userId)
  res.json({ content: parsed.data.content })
})

router.put('/admin/settings/bank', requireAdminAuth, async (req: Request, res: Response) => {
  const parsed = z.object({
    bankName: z.string().trim().min(2).max(100),
    accountName: z.string().trim().min(2).max(100),
    accountNumber: z.string().trim().regex(/^\d{10}$/),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a bank name, account name, and valid 10-digit account number.' })
    return
  }
  await updateSetting('ACTIVATION_BANK_DETAILS', JSON.stringify(parsed.data), req.auth!.userId)
  res.json(parsed.data)
})

export { receiptUpload }
export default router
