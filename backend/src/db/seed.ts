import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { randomUUID } from 'node:crypto'
import { and, eq, isNull, ne } from 'drizzle-orm'
import { db, sqlite } from './client.js'
import { appSettings, catalogItems, users } from './schema.js'
import { CUSTOMER_SERVICE_CONTACT, INITIAL_AGREEMENT } from './defaults.js'

const now = new Date()
const adminEmail = 'admin@gst.com'
const adminUsername = 'gstadmin'
const legacyTerms =
  'By using GST, you agree to provide accurate account and payment information. A one-time ₦2,000 activation payment is required before shopping and installment features are available. Submitted payment receipts are reviewed by GST administrators. Token purchases and installment remittances are recorded in your account. Product availability and prices may change; a plan is confirmed only after review by GST.'
export async function runSeed({ includeCatalogSamples = false }: { includeCatalogSamples?: boolean } = {}): Promise<void> {
const [admin] = await db.select().from(users).where(eq(users.email, adminEmail))

const adminId = admin?.id ?? randomUUID()
if (!admin) {
  await db.insert(users).values({
    id: adminId,
    fullName: 'Fair Buy Administrator',
    email: adminEmail,
    username: adminUsername,
    passwordHash: await bcrypt.hash('Admin@123', 12),
    role: 'ADMIN',
    activationStatus: 'APPROVED',
    createdAt: now,
  })
} else if (!admin.username) {
  await db.update(users).set({ username: adminUsername }).where(eq(users.id, admin.id))
}

const settings = [
  {
    id: randomUUID(),
    key: 'TERMS_AND_CONDITIONS' as const,
    content: INITIAL_AGREEMENT,
  },
  {
    id: randomUUID(),
    key: 'ACTIVATION_BANK_DETAILS' as const,
    content: JSON.stringify({
      bankName: 'Fidelity Bank Plc',
      accountName: 'Gastine Supa Trade Limited',
      accountNumber: '5540032530',
    }),
  },
  {
    id: randomUUID(),
    key: 'CUSTOMER_SERVICE_CONTACT' as const,
    content: JSON.stringify(CUSTOMER_SERVICE_CONTACT),
  },
]

for (const setting of settings) {
  const [existing] = await db
    .select({ id: appSettings.id, content: appSettings.content })
    .from(appSettings)
    .where(eq(appSettings.key, setting.key))
  if (!existing) {
    await db.insert(appSettings).values({
      ...setting,
      updatedAt: now,
      updatedByAdminId: adminId,
    })
  } else if (
    setting.key === 'TERMS_AND_CONDITIONS' &&
    (existing.content === legacyTerms ||
      existing.content.includes('The item price is locked when GST accepts the order and receives the required initial payment.'))
  ) {
    await db
      .update(appSettings)
      .set({
        content: INITIAL_AGREEMENT,
        updatedAt: now,
        updatedByAdminId: adminId,
      })
      .where(eq(appSettings.key, 'TERMS_AND_CONDITIONS'))
  } else if (
    setting.key === 'ACTIVATION_BANK_DETAILS' &&
    existing.content === JSON.stringify({
      bankName: 'Access Bank',
      accountName: 'GST Technologies Ltd',
      accountNumber: '0123456789',
    })
  ) {
    await db
      .update(appSettings)
      .set({
        content: setting.content,
        updatedAt: now,
        updatedByAdminId: adminId,
      })
      .where(eq(appSettings.key, 'ACTIVATION_BANK_DETAILS'))
  } else if (
    setting.key === 'CUSTOMER_SERVICE_CONTACT' &&
    existing.content !== setting.content
  ) {
    await db
      .update(appSettings)
      .set({
        content: setting.content,
        updatedAt: now,
        updatedByAdminId: adminId,
      })
      .where(eq(appSettings.key, 'CUSTOMER_SERVICE_CONTACT'))
  }
}

const nextMonthlyDueAt = new Date(now)
nextMonthlyDueAt.setMonth(nextMonthlyDueAt.getMonth() + 1)
await db
  .update(users)
  .set({ monthlyChargeDueAt: nextMonthlyDueAt })
  .where(and(
    eq(users.activationStatus, 'APPROVED'),
    ne(users.role, 'ADMIN'),
    isNull(users.monthlyChargeDueAt),
  ))

const samples = [
  {
    category: 'Television',
    brand: 'Samsung',
    model: 'Crystal UHD DU7000',
    inchesOrSize: '55 inch',
    priceNgn: 785000,
    specs: '4K UHD, HDR, Smart TV, Tizen OS',
  },
  {
    category: 'Television',
    brand: 'LG',
    model: 'UR8000',
    inchesOrSize: '50 inch',
    priceNgn: 690000,
    specs: '4K UHD, HDR10 Pro, webOS Smart TV',
  },
  {
    category: 'Television',
    brand: 'Hisense',
    model: 'A6 Series',
    inchesOrSize: '43 inch',
    priceNgn: 438000,
    specs: '4K UHD, Dolby Vision, VIDAA Smart TV',
  },
  {
    category: 'Fridge',
    brand: 'Samsung',
    model: 'RT31CG5420S9',
    inchesOrSize: '315 L',
    priceNgn: 1250000,
    specs: 'Top mount freezer, inverter compressor, all-around cooling',
  },
  {
    category: 'Fridge',
    brand: 'LG',
    model: 'GN-B392PLGB',
    inchesOrSize: '395 L',
    priceNgn: 1490000,
    specs: 'Bottom freezer, Smart Inverter, DoorCooling+',
  },
  {
    category: 'Fridge',
    brand: 'Hisense',
    model: 'REF203DR',
    inchesOrSize: '203 L',
    priceNgn: 625000,
    specs: 'Double door, frost free, energy efficient',
  },
]

if (includeCatalogSamples) {
  for (const item of samples) {
    const [existing] = await db
      .select({ id: catalogItems.id })
      .from(catalogItems)
      .where(eq(catalogItems.model, item.model))
    if (!existing) {
      await db.insert(catalogItems).values({
        id: randomUUID(),
        ...item,
        inStock: true,
        createdAt: now,
      })
    }
  }
}

console.info(
  `Seed complete. Admin: ${adminEmail} / Admin@123${admin ? ' (existing account preserved)' : ''}`,
)
}

// When executed directly (`npm run db:seed`), run the seed and close the
// database. When imported for startup seeding, the caller owns the connection.
const invokedDirectly = process.argv[1]?.endsWith('db/seed.ts')
if (invokedDirectly) {
  await runSeed({ includeCatalogSamples: true })
  sqlite.close()
}
