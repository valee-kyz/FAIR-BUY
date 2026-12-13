import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    username: text('username'),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['USER', 'CUSTOMER', 'AGENT', 'ADMIN'] })
      .notNull()
      .default('USER'),
    activationStatus: text('activation_status', {
      enum: ['UNPAID', 'PENDING_APPROVAL', 'APPROVED'],
    })
      .notNull()
      .default('UNPAID'),
    tokenBalance: integer('token_balance').notNull().default(0),
    agentCode: text('agent_code'),
    acCode: text('ac_code'),
    avatarUrl: text('avatar_url'),
    commissionBalanceNgn: integer('commission_balance_ngn').notNull().default(0),
    specialAccountUnlocked: integer('special_account_unlocked', { mode: 'boolean' })
      .notNull()
      .default(false),
    specialAccountBalanceNgn: real('special_account_balance_ngn')
      .notNull()
      .default(0),
    monthlyChargeDueAt: integer('monthly_charge_due_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    emailUnique: uniqueIndex('users_email_unique').on(table.email),
    usernameUnique: uniqueIndex('users_username_unique').on(table.username),
    agentCodeUnique: uniqueIndex('users_agent_code_unique').on(table.agentCode),
    acCodeUnique: uniqueIndex('users_ac_code_unique').on(table.acCode),
    activationIndex: index('users_activation_status_idx').on(
      table.activationStatus,
    ),
  }),
)

export const customerProfiles = sqliteTable(
  'customer_profiles',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    gender: text('gender').notNull(),
    dateOfBirth: text('date_of_birth').notNull(),
    phoneNumber: text('phone_number').notNull(),
    residentialAddress: text('residential_address').notNull(),
    stateOfOrigin: text('state_of_origin').notNull(),
    maritalStatus: text('marital_status').notNull(),
    nextOfKinName: text('next_of_kin_name').notNull(),
    nextOfKinPhone: text('next_of_kin_phone').notNull(),
    nextOfKinRelationship: text('next_of_kin_relationship').notNull(),
    bankAccountName: text('bank_account_name').notNull(),
    bankName: text('bank_name').notNull(),
    bankAccountNumber: text('bank_account_number').notNull(),
    agentMarketerCode: text('agent_marketer_code').notNull(),
  },
  (table) => ({
    phoneIndex: index('customer_profiles_phone_number_idx').on(table.phoneNumber),
  }),
)

export const appSettings = sqliteTable(
  'app_settings',
  {
    id: text('id').primaryKey(),
    key: text('key', {
      enum: [
        'TERMS_AND_CONDITIONS',
        'ACTIVATION_BANK_DETAILS',
        'CUSTOMER_SERVICE_CONTACT',
      ],
    })
      .notNull(),
    content: text('content').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedByAdminId: text('updated_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => ({
    settingKeyIndex: uniqueIndex('app_settings_key_unique').on(table.key),
  }),
)

export const activationPayments = sqliteTable(
  'activation_payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountNgn: integer('amount_ngn').notNull().default(2000),
    senderName: text('sender_name').notNull(),
    paymentReference: text('payment_reference').notNull(),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status', {
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
    })
      .notNull()
      .default('PENDING'),
    reviewedByAdminId: text('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('activation_payments_user_id_idx').on(table.userId),
    statusIndex: index('activation_payments_status_idx').on(table.status),
  }),
)

export const monthlyPayments = sqliteTable(
  'monthly_payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountNgn: integer('amount_ngn').notNull().default(2000),
    senderName: text('sender_name').notNull(),
    paymentReference: text('payment_reference').notNull(),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status', { enum: ['PENDING', 'APPROVED', 'REJECTED'] })
      .notNull()
      .default('PENDING'),
    reviewedByAdminId: text('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('monthly_payments_user_id_idx').on(table.userId),
    statusIndex: index('monthly_payments_status_idx').on(table.status),
  }),
)

export const catalogItems = sqliteTable(
  'catalog_items',
  {
    id: text('id').primaryKey(),
    category: text('category').notNull(),
    brand: text('brand').notNull(),
    model: text('model').notNull(),
    inchesOrSize: text('inches_or_size').notNull(),
    condition: text('condition').notNull().default('NEW'),
    priceNgn: integer('price_ngn').notNull(),
    specs: text('specs').notNull(),
    imageUrl: text('image_url'),
    inStock: integer('in_stock', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    categoryIndex: index('catalog_items_category_idx').on(table.category),
  }),
)

export const tokenTransactions = sqliteTable(
  'token_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokensPurchased: integer('tokens_purchased').notNull(),
    amountNgn: integer('amount_ngn').notNull(),
    planName: text('plan_name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('token_transactions_user_id_idx').on(table.userId),
  }),
)

export const tokenPayments = sqliteTable(
  'token_payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokensPurchased: integer('tokens_purchased').notNull(),
    amountNgn: integer('amount_ngn').notNull(),
    planName: text('plan_name').notNull(),
    senderName: text('sender_name').notNull(),
    paymentReference: text('payment_reference').notNull(),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status', { enum: ['PENDING', 'APPROVED', 'REJECTED'] })
      .notNull()
      .default('PENDING'),
    reviewedByAdminId: text('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('token_payments_user_id_idx').on(table.userId),
    statusIndex: index('token_payments_status_idx').on(table.status),
  }),
)

export const planRequests = sqliteTable(
  'plan_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id),
    frequency: text('frequency', { enum: ['DAILY', 'WEEKLY', 'MONTHLY'] }).notNull(),
    totalPriceNgn: integer('total_price_ngn').notNull(),
    totalPeriods: integer('total_periods').notNull(),
    amountPerPeriodNgn: integer('amount_per_period_ngn').notNull(),
    senderName: text('sender_name').notNull(),
    paymentReference: text('payment_reference').notNull(),
    deliveryName: text('delivery_name').notNull().default(''),
    deliveryPhone: text('delivery_phone').notNull().default(''),
    deliveryAddress: text('delivery_address').notNull().default(''),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status', { enum: ['PENDING', 'APPROVED', 'REJECTED'] })
      .notNull()
      .default('PENDING'),
    reviewedByAdminId: text('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('plan_requests_user_id_idx').on(table.userId),
    statusIndex: index('plan_requests_status_idx').on(table.status),
  }),
)

export const installmentPlans = sqliteTable(
  'installment_plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id),
    frequency: text('frequency', { enum: ['DAILY', 'WEEKLY', 'MONTHLY'] }).notNull(),
    totalPriceNgn: integer('total_price_ngn').notNull(),
    totalPeriods: integer('total_periods').notNull(),
    amountPerPeriodNgn: real('amount_per_period_ngn').notNull(),
    periodsPaid: integer('periods_paid').notNull().default(0),
    amountRemittedNgn: integer('amount_remitted_ngn').notNull().default(0),
    status: text('status', { enum: ['ACTIVE', 'COMPLETED'] })
      .notNull()
      .default('ACTIVE'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('installment_plans_user_id_idx').on(table.userId),
  }),
)

export const installmentRemittances = sqliteTable(
  'installment_remittances',
  {
    id: text('id').primaryKey(),
    installmentPlanId: text('installment_plan_id')
      .notNull()
      .references(() => installmentPlans.id, { onDelete: 'cascade' }),
    amountNgn: integer('amount_ngn').notNull(),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status', { enum: ['PENDING', 'CONFIRMED'] })
      .notNull()
      .default('PENDING'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    planIndex: index('installment_remittances_plan_id_idx').on(
      table.installmentPlanId,
    ),
    statusIndex: index('installment_remittances_status_idx').on(table.status),
  }),
)

export const specialAccountPins = sqliteTable(
  'special_account_pins',
  {
    id: text('id').primaryKey(),
    pin: text('pin').notNull(),
    assignedUserId: text('assigned_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    redeemedByUserId: text('redeemed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    redeemedAt: integer('redeemed_at', { mode: 'timestamp' }),
    revokedAt: integer('revoked_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    pinUnique: uniqueIndex('special_account_pins_pin_unique').on(table.pin),
    assignedUserIndex: index('special_account_pins_assigned_user_idx').on(
      table.assignedUserId,
    ),
  }),
)

export const specialAccountTransactions = sqliteTable(
  'special_account_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    installmentRemittanceId: text('installment_remittance_id')
      .notNull()
      .references(() => installmentRemittances.id, { onDelete: 'cascade' }),
    amountNgn: real('amount_ngn').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    remittanceUnique: uniqueIndex(
      'special_account_transactions_remittance_unique',
    ).on(table.installmentRemittanceId),
    userIndex: index('special_account_transactions_user_id_idx').on(
      table.userId,
    ),
  }),
)

export const agentCommissions = sqliteTable(
  'agent_commissions',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    installmentRemittanceId: text('installment_remittance_id')
      .notNull()
      .references(() => installmentRemittances.id, { onDelete: 'cascade' }),
    amountNgn: integer('amount_ngn').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    remittanceUnique: uniqueIndex('agent_commissions_remittance_unique').on(
      table.installmentRemittanceId,
    ),
    agentIndex: index('agent_commissions_agent_id_idx').on(table.agentId),
  }),
)

export const withdrawalRequests = sqliteTable(
  'withdrawal_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['ITEM', 'CASH'] }).notNull(),
    amountNgn: integer('amount_ngn').notNull(),
    status: text('status', { enum: ['PENDING', 'RELEASED', 'REJECTED'] })
      .notNull()
      .default('PENDING'),
    reviewedByAdminId: text('reviewed_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => ({
    userIndex: index('withdrawal_requests_user_id_idx').on(table.userId),
    statusIndex: index('withdrawal_requests_status_idx').on(table.status),
  }),
)
