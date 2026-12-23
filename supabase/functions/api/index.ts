import { create, verify } from 'https://deno.land/x/djwt@v3.0.2/mod.ts'
import { hash, compare } from 'npm:bcryptjs@3.0.2'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { z } from 'npm:zod@3.24.2'

const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const JWT_SECRET = Deno.env.get('JWT_SECRET')
if (!JWT_SECRET) {
  console.error('JWT_SECRET is not configured; refusing to issue or accept tokens with a fallback secret.')
}
if (!SERVICE_ROLE_KEY || !SUPABASE_URL) {
  console.error('Supabase service credentials are not configured.')
}
const SPECIAL_ACCOUNT_CODE = (Deno.env.get('SPECIAL_ACCOUNT_CODE') ?? '').trim().toUpperCase()

// ---------- CORS allowlist ----------
const DEFAULT_ALLOWED_ORIGINS = [
  'https://fairbuystore.com',
  'https://www.fairbuystore.com',
  'https://fair-buy.netlify.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]
const allowedOrigins = new Set(
  [...DEFAULT_ALLOWED_ORIGINS, ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',')]
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
)

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin')?.trim().replace(/\/+$/, '')
  const allowOrigin = origin && allowedOrigins.has(origin) ? origin : null
  return {
    ...(allowOrigin ? { 'Access-Control-Allow-Origin': allowOrigin } : {}),
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-idempotency-key',
  }
}

// ---------- request limits / errors ----------
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_MULTIPART_BYTES = MAX_RECEIPT_BYTES + 64 * 1024
const MAX_JSON_BYTES = 256 * 1024

class HttpError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status = 400, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}

async function readBodyBytes(req: Request, maxBytes: number): Promise<Uint8Array> {
  const contentLength = req.headers.get('content-length')
  if (contentLength) {
    const declared = Number(contentLength)
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError('The request body is too large.', 413, 'PAYLOAD_TOO_LARGE')
    }
  }
  if (!req.body) return new Uint8Array(0)
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        try { await reader.cancel() } catch { /* stream already closed */ }
        throw new HttpError('The request body is too large.', 413, 'PAYLOAD_TOO_LARGE')
      }
      chunks.push(value)
    }
  } finally {
    try { reader.releaseLock() } catch { /* ignore */ }
  }
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

async function readJson(req: Request, maxBytes = MAX_JSON_BYTES): Promise<unknown> {
  const bytes = await readBodyBytes(req, maxBytes)
  const text = new TextDecoder().decode(bytes).trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError('Invalid JSON body.', 400, 'INVALID_JSON')
  }
}

async function readFormData(req: Request, maxBytes = MAX_MULTIPART_BYTES): Promise<FormData> {
  const contentType = req.headers.get('content-type') ?? ''
  const lower = contentType.toLowerCase()
  if (!lower.startsWith('multipart/form-data') && !lower.startsWith('application/x-www-form-urlencoded')) {
    throw new HttpError('Invalid form submission.', 400, 'INVALID_FORM')
  }
  const bytes = await readBodyBytes(req, maxBytes)
  try {
    return await new Response(bytes, { headers: { 'content-type': contentType } }).formData()
  } catch {
    throw new HttpError('The form submission could not be read.', 400, 'INVALID_FORM')
  }
}

// ---------- persistent progressive rate limiting / lockout ----------
type RateLimitState = {
  blocked: boolean
  stage: number
  retryAfterSeconds: number
  lockedUntil: string | null
}

type RateLimitRow = {
  blocked?: unknown
  stage?: unknown
  retry_after_seconds?: unknown
  locked_until?: unknown
}

function normalizeRateLimitRow(raw: unknown): RateLimitState {
  const row = (Array.isArray(raw) ? raw[0] : raw) as RateLimitRow | null
  const lockedUntilRaw = row?.locked_until
  return {
    blocked: Boolean(row?.blocked),
    stage: Number.isFinite(Number(row?.stage)) ? Number(row?.stage) : 0,
    retryAfterSeconds: Number.isFinite(Number(row?.retry_after_seconds))
      ? Math.max(1, Math.ceil(Number(row?.retry_after_seconds)))
      : 1,
    lockedUntil: typeof lockedUntilRaw === 'string' ? lockedUntilRaw : null,
  }
}

function clientIp(req: Request): string {
  const candidate =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-real-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0] ||
    'unknown'
  return candidate.trim().slice(0, 64) || 'unknown'
}

function normalizedIdentifier(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().slice(0, 256) : ''
}

function rateLimitKey(scope: string, req: Request, identifier?: string, userId?: string): string {
  const parts = [scope, `ip:${clientIp(req)}`]
  if (identifier) parts.push(`id:${normalizedIdentifier(identifier)}`)
  if (userId) parts.push(`u:${userId}`)
  return parts.join('|')
}

function rateLimitUnavailable(context: string, issue: unknown): RateLimitState {
  const detail = issue instanceof Error ? issue.message : String(issue)
  console.error(`Rate limit ${context} failed; continuing without lockout: ${detail.slice(0, 200)}`)
  return { blocked: false, stage: 0, retryAfterSeconds: 1, lockedUntil: null }
}

async function rateLimitCheck(db: SupabaseClient, key: string): Promise<RateLimitState> {
  try {
    const { data, error } = await db.rpc('rate_limit_check', { p_key: key })
    if (error) return rateLimitUnavailable('check', error)
    return normalizeRateLimitRow(data)
  } catch (issue) {
    return rateLimitUnavailable('check', issue)
  }
}

async function rateLimitFailure(db: SupabaseClient, key: string): Promise<RateLimitState> {
  try {
    const { data, error } = await db.rpc('rate_limit_record_failure', { p_key: key })
    if (error) return rateLimitUnavailable('failure', error)
    return normalizeRateLimitRow(data)
  } catch (issue) {
    return rateLimitUnavailable('failure', issue)
  }
}

async function rateLimitReset(db: SupabaseClient, key: string): Promise<void> {
  try {
    const { error } = await db.rpc('rate_limit_reset', { p_key: key })
    if (error) console.error(`Rate limit reset failed: ${error.message.slice(0, 200)}`)
  } catch (issue) {
    const detail = issue instanceof Error ? issue.message : String(issue)
    console.error(`Rate limit reset failed: ${detail.slice(0, 200)}`)
  }
}

// ---------- file content inspection (magic numbers, not extensions) ----------
type DetectedFile = { mime: string; ext: string }

const IMAGE_MIMES: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
}

function bytesAt(bytes: Uint8Array, offset: number, count: number): string {
  let out = ''
  for (let i = offset; i < offset + count && i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i])
  }
  return out
}

function matchesSignature(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false
  }
  return true
}

function containsDangerousMarkup(bytes: Uint8Array): boolean {
  // Scan a bounded Latin-1 view for embedded active content (polyglot / XSS vectors).
  let text = ''
  const limit = Math.min(bytes.length, 2 * 1024 * 1024)
  for (let i = 0; i < limit; i += 1) text += String.fromCharCode(bytes[i])
  const lower = text.toLowerCase()
  const markers = [
    '<script', '</script', '<html', '<!doctype', '<svg', '<iframe', '<object', '<embed',
    '<?php', 'javascript:', 'vbscript:', 'data:text/html',
  ]
  return markers.some((marker) => lower.includes(marker))
}

function trimTrailingImagePadding(bytes: Uint8Array): number {
  // Some phone cameras leave NUL bytes or whitespace padding after the image
  // end marker. Ignore only that padding; any other trailing data is rejected.
  let end = bytes.length
  while (end > 0) {
    const byte = bytes[end - 1]
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d || byte === 0x00) end -= 1
    else break
  }
  return end
}

function pdfEndsWithEofMarker(bytes: Uint8Array): boolean {
  const marker = '%%EOF'
  let end = bytes.length
  // Ignore trailing whitespace or zero padding that some generators leave after EOF.
  while (end > 0) {
    const byte = bytes[end - 1]
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d || byte === 0x00) end -= 1
    else break
  }
  if (end < marker.length) return false
  for (let i = 0; i < marker.length; i += 1) {
    if (bytes[end - marker.length + i] !== marker.charCodeAt(i)) return false
  }
  return true
}

export function detectFileType(bytes: Uint8Array): DetectedFile | null {
  if (bytes.length < 8) return null

  // Reject known executable / archive / script signatures outright.
  const dangerousSignatures: number[][] = [
    [0x4d, 0x5a], // MZ (Windows PE)
    [0x7f, 0x45, 0x4c, 0x46], // ELF
    [0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe], // Mach-O
    [0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06], [0x50, 0x4b, 0x07, 0x08], // ZIP / office / jar
    [0x1f, 0x8b], // gzip
    [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07], // RAR
    [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], // 7z
    [0x23, 0x21], // shebang script
  ]
  if (dangerousSignatures.some((sig) => matchesSignature(bytes, sig))) return null

  // Reject HTML / SVG / XML / script payloads masquerading as files.
  let firstIndex = 0
  while (firstIndex < bytes.length && (bytes[firstIndex] === 0xef || bytes[firstIndex] === 0xbb || bytes[firstIndex] === 0xbf || bytes[firstIndex] === 0x20 || bytes[firstIndex] === 0x09 || bytes[firstIndex] === 0x0a || bytes[firstIndex] === 0x0d)) {
    firstIndex += 1
  }
  const firstChar = firstIndex < bytes.length ? String.fromCharCode(bytes[firstIndex]) : ''
  if (firstChar === '<') return null

  let detected: DetectedFile | null = null
  if (matchesSignature(bytes, [0xff, 0xd8, 0xff])) {
    // JPEG: verify the header magic only. Camera photos can carry trailing
    // metadata or padding after the end marker, so do not require FF D9 at EOF.
    // Embedded script/HTML markup is still rejected by containsDangerousMarkup.
    detected = { mime: IMAGE_MIMES.jpeg, ext: EXTENSIONS['image/jpeg'] }
  } else if (matchesSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    // PNG must end with the IEND chunk; other trailing bytes indicate appended data.
    const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]
    const pngEnd = trimTrailingImagePadding(bytes)
    if (!matchesSignature(bytes, iend, pngEnd - iend.length)) return null
    detected = { mime: IMAGE_MIMES.png, ext: EXTENSIONS['image/png'] }
  } else if (bytesAt(bytes, 0, 4) === 'RIFF' && bytesAt(bytes, 8, 4) === 'WEBP') {
    const riffSize = bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24)
    if (riffSize + 8 !== trimTrailingImagePadding(bytes)) return null
    detected = { mime: IMAGE_MIMES.webp, ext: EXTENSIONS['image/webp'] }
  } else if (bytesAt(bytes, 0, 5) === '%PDF-') {
    // Require the file to end at a %%EOF marker (trailing whitespace is fine,
    // trailing data is not). Multi-page and incrementally updated PDFs still
    // end with their last %%EOF marker, so they keep working.
    if (!pdfEndsWithEofMarker(bytes)) return null
    detected = { mime: IMAGE_MIMES.pdf, ext: EXTENSIONS['application/pdf'] }
  }

  if (!detected) return null
  if (containsDangerousMarkup(bytes)) return null
  return detected
}

function assertDeclaredMatches(declared: string, detected: DetectedFile, allowed: string[]): void {
  if (!allowed.includes(detected.mime)) {
    throw new HttpError('This file type is not allowed.', 400, 'INVALID_FILE_TYPE')
  }
  if (declared !== detected.mime) {
    throw new HttpError('The file content does not match its declared type.', 400, 'FILE_TYPE_MISMATCH')
  }
}

function sanitizeDisplayName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/^.*[\\/]/, '').trim().slice(0, 120)
  return cleaned || null
}

function assertFormFields(form: FormData, allowed: string[]): void {
  const allowedSet = new Set(allowed)
  for (const key of form.keys()) {
    if (!allowedSet.has(key)) {
      throw new HttpError('This request contains unsupported fields.', 400, 'UNKNOWN_FIELD')
    }
  }
}

function sha1Hex(input: string): Promise<string> {
  return crypto.subtle.digest('SHA-1', new TextEncoder().encode(input)).then((buffer) =>
    Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}

function sha256Hex(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest('SHA-256', bytes).then((buffer) =>
    Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

type UserRole = 'USER' | 'CUSTOMER' | 'AGENT' | 'ADMIN'
type AuthClaims = { userId: string; role: UserRole; signedInAt?: string }

function adminDb(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
}

type Json = Record<string, unknown>

const securityHeaders: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cache-Control': 'no-store',
}

function jsonResponse(
  cors: Record<string, string>,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, ...securityHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  })
}

function logIssue(requestId: string, context: string, issue: unknown): void {
  let detail = 'unknown error'
  if (issue instanceof Error) detail = issue.message
  else if (typeof issue === 'string') detail = issue
  detail = detail
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[redacted-token]')
    .slice(0, 300)
  console.error(`[${requestId}] ${context}: ${detail}`)
}

function uuid(): string {
  return crypto.randomUUID()
}

function nowIso(): string {
  return new Date().toISOString()
}

const AGENT_COMMISSION_RATE = 0.02

const pinLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const pinDigits = '0123456789'

function randomIndex(max: number): number {
  const buffer = new Uint32Array(1)
  crypto.getRandomValues(buffer)
  return buffer[0] % max
}

function generateSpecialAccountPin(): string {
  const letters = Array.from({ length: 3 }, () => pinLetters[randomIndex(pinLetters.length)])
  const digits = Array.from({ length: 3 }, () => pinDigits[randomIndex(pinDigits.length)])
  return [...letters, ...digits].join('')
}

function calculateAgentPlanCommission(principalPaidNgn: number): number {
  return Math.round(principalPaidNgn * AGENT_COMMISSION_RATE)
}

function isFiftyTwoWeekPlan(frequency: unknown, totalPeriods: number): boolean {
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

function countFiftyTwoWeekPayments(
  totalPriceNgn: number,
  startPeriod: number,
  amountNgn: number,
): number | null {
  if (amountNgn <= 0) return null
  for (let count = 1; startPeriod + count <= 52; count++) {
    if (fiftyTwoWeekPaymentSum(totalPriceNgn, startPeriod, count) === amountNgn) return count
  }
  return null
}

function findFiftyTwoWeekPaymentCount(
  totalPriceNgn: number,
  startPeriod: number,
  amountNgn: number,
): number | null {
  for (let start = startPeriod; start < 52; start++) {
    const count = countFiftyTwoWeekPayments(totalPriceNgn, start, amountNgn)
    if (count !== null) return count
  }
  return null
}

function principalAmountPaid(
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

const canonicalBrands = [
  'Hisense', 'LG', 'Samsung', 'Sony', 'TCL', 'Panasonic', 'Skyrun', 'Polystar', 'Bruhm', 'Sharp',
  'Haier Thermocool', 'Thermocool', 'Nasco', 'Bosch', 'Scanfrost', 'Canon', 'Century', 'Saisho',
  'Qasa', 'Ox', 'Binatone', 'Nexus', 'Firman', 'Elepaq', 'Sumec', 'Tiger', 'Mikano', 'Senwei',
  'Man Max', 'Maxi', 'Kenwood', 'itel', 'Infinix', 'Mouka', 'Rest Point',
]

// Normalize brand casing so "hisense" and "Hisense" group under one brand section.
function normalizeBrand(value: string): string {
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned) return cleaned
  const lower = cleaned.toLowerCase()
  const match = canonicalBrands.find((brand) => brand.toLowerCase() === lower)
  if (match) return match
  if (lower === 'lg') return 'LG'
  return cleaned
    .split(' ')
    .map((word) => (word.length <= 1 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1).toLowerCase()))
    .join(' ')
}

const catalogTextFieldRules = {
  category: { min: 2, max: 80, label: 'Category' },
  brand: { min: 1, max: 80, label: 'Brand' },
  model: { min: 1, max: 120, label: 'Model' },
  inchesOrSize: { min: 1, max: 40, label: 'Size' },
  condition: { min: 0, max: 40, label: 'Condition' },
  specs: { min: 1, max: 1000, label: 'Specifications' },
  color: { min: 0, max: 40, label: 'Color / variant' },
  description: { min: 0, max: 2000, label: 'Description' },
  sizeOptions: { min: 0, max: 300, label: 'Size options' },
} as const

type CatalogTextField = keyof typeof catalogTextFieldRules

function catalogTextFieldError(field: CatalogTextField, value: string): string | null {
  const { min, max, label } = catalogTextFieldRules[field]
  if (value.length < min) {
    return min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`
  }
  if (value.length > max) return `${label} must be ${max} characters or fewer.`
  return null
}

// price_ngn is an integer column. Accept plain numbers and formatted strings
// such as "₦785,000" or "785000.00", then round to the nearest naira.
function parseCatalogPriceNgn(raw: unknown): number | null {
  let parsed: number
  if (typeof raw === 'number') {
    parsed = raw
  } else if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/^(?:₦|NGN|N)\s*/i, '').replace(/[\s,]/g, '')
    if (!cleaned) return null
    parsed = Number(cleaned)
  } else {
    return null
  }
  if (!Number.isFinite(parsed)) return null
  const rounded = Math.round(parsed)
  if (rounded < 1 || rounded > 1_000_000_000) return null
  return rounded
}

async function sendWelcomeEmail(db: SupabaseClient, userId: string): Promise<void> {
  try {
    const apiKey = Deno.env.get('RESEND_API_KEY')
    if (!apiKey) {
      console.warn('RESEND_API_KEY is not configured; welcome email skipped.')
      return
    }
    const { data: user } = await db
      .from('users')
      .select('full_name, email')
      .eq('id', userId)
      .maybeSingle()
    if (!user?.email) return
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Fair Buy <onboarding@resend.dev>',
        to: [user.email],
        subject: 'Welcome to Fair Buy — your account is active!',
        html: `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
            <div style="background:#173d2d;border-radius:16px;padding:28px;text-align:center">
              <h1 style="color:#ffffff;margin:0;font-size:22px">Welcome to Fair Buy, ${user.full_name}!</h1>
            </div>
            <div style="padding:24px 8px">
              <p style="font-size:15px;line-height:1.6">Your ₦2,000 activation payment has been confirmed and your account is now <strong>active</strong>.</p>
              <p style="font-size:15px;line-height:1.6">You can now browse the catalog, buy tokens, and set up weekly or monthly installment plans for the things you need.</p>
              <p style="font-size:15px;line-height:1.6;margin-bottom:4px"><strong>What happens next:</strong></p>
              <ul style="font-size:14px;line-height:1.7;padding-left:20px">
                <li>A ₦2,000 monthly service charge applies; we will notify you when it is due.</li>
                <li>Pay on time to keep your account access uninterrupted.</li>
              </ul>
              <p style="font-size:15px;line-height:1.6">Thank you for choosing Gastine Supa Trade Limited. Good things, within reach!</p>
            </div>
          </div>
        `,
      }),
    })
    if (!response.ok) {
      console.error('Welcome email failed:', await response.text())
    }
  } catch (issue) {
    console.error('Welcome email error:', issue)
  }
}

async function sendPayoutDecisionEmail(
  db: SupabaseClient,
  userId: string,
  decision: 'RELEASED' | 'REJECTED',
  amountNgn: number,
): Promise<void> {
  try {
    const apiKey = Deno.env.get('RESEND_API_KEY')
    if (!apiKey) {
      console.warn('RESEND_API_KEY is not configured; payout decision email skipped.')
      return
    }
    const { data: user } = await db
      .from('users')
      .select('full_name, email')
      .eq('id', userId)
      .maybeSingle()
    if (!user?.email) return
    const released = decision === 'RELEASED'
    const amount = `₦${amountNgn.toLocaleString('en-NG')}`
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Fair Buy <onboarding@resend.dev>',
        to: [user.email],
        subject: released
          ? `Commission payout approved — ${amount}`
          : `Commission payout request rejected — ${amount}`,
        html: `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
            <div style="background:#173d2d;border-radius:16px;padding:28px;text-align:center">
              <h1 style="color:#ffffff;margin:0;font-size:22px">${released ? 'Commission payout approved' : 'Commission payout rejected'}, ${user.full_name}!</h1>
            </div>
            <div style="padding:24px 8px">
              <p style="font-size:15px;line-height:1.6">${released
                ? `Your commission payout of <strong>${amount}</strong> has been approved and is being released to you.`
                : `Your commission payout request of <strong>${amount}</strong> was rejected by Admin. Your commission balance was not deducted.`}</p>
              <p style="font-size:15px;line-height:1.6">Thank you for choosing Gastine Supa Trade Limited. Good things, within reach!</p>
            </div>
          </div>
        `,
      }),
    })
    if (!response.ok) {
      console.error('Payout decision email failed:', await response.text())
    }
  } catch (issue) {
    console.error('Payout decision email error:', issue)
  }
}

async function createToken(claims: AuthClaims): Promise<string> {
  if (!JWT_SECRET) throw new Error('JWT_SECRET is not configured')
  const signedInAt = claims.signedInAt ?? nowIso()
  const issuedAt = Math.floor(new Date(signedInAt).getTime() / 1000)
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(JWT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
  return await create(
    { alg: 'HS256', typ: 'JWT' },
    {
      role: claims.role,
      sub: claims.userId,
      exp: issuedAt + 7 * 24 * 60 * 60,
      iat: issuedAt,
      signed_in_at: signedInAt,
    },
    key,
  )
}

async function verifyAuth(header: string | null, db: SupabaseClient): Promise<AuthClaims | null> {
  if (!JWT_SECRET) return null
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice(7)
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(JWT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    )
    const payload = await verify(token, key)
    const sub = payload.sub
    if (typeof sub !== 'string' || !/^[0-9a-f-]{36}$/i.test(sub)) return null
    const signedInAt = typeof payload.signed_in_at === 'string'
      ? payload.signed_in_at
      : typeof payload.iat === 'number'
        ? new Date(payload.iat * 1000).toISOString()
        : undefined
    // Role and existence are re-checked against the database so revoked or
    // downgraded accounts cannot keep using stale token claims.
    const { data: user, error } = await db.from('users').select('role').eq('id', sub).maybeSingle()
    if (error || !user) return null
    const role = user.role
    if (typeof role !== 'string' || !['USER', 'CUSTOMER', 'AGENT', 'ADMIN'].includes(role)) return null
    return { userId: sub, role: role as UserRole, signedInAt }
  } catch {
    return null
  }
}

function safeUser(row: Record<string, unknown>): Record<string, unknown> {
  const { password_hash: _passwordHash, ...rest } = row
  return rest
}

function mapUser(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    username: row.username,
    role: row.role,
    activationStatus: row.activation_status,
    tokenBalance: row.token_balance,
    agentCode: row.agent_code,
    acCode: row.ac_code,
    avatarUrl: row.avatar_url,
    commissionBalanceNgn: row.commission_balance_ngn,
    specialAccountUnlocked: row.special_account_unlocked,
    specialAccountBalanceNgn: Number(row.special_account_balance_ngn ?? 0),
    monthlyChargeDueAt: row.monthly_charge_due_at,
    createdAt: row.created_at,
  }
}

function mapPayment(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    userId: row.user_id,
    amountNgn: row.amount_ngn,
    senderName: row.sender_name,
    paymentReference: row.payment_reference,
    receiptUrl: row.receipt_url,
    status: row.status,
    reviewedByAdminId: row.reviewed_by_admin_id,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  }
}

function mapPlanRequest(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    userId: row.user_id,
    catalogItemId: row.catalog_item_id,
    frequency: row.frequency,
    totalPriceNgn: row.total_price_ngn,
    totalPeriods: row.total_periods,
    amountPerPeriodNgn: row.amount_per_period_ngn,
    senderName: row.sender_name,
    paymentReference: row.payment_reference,
    deliveryName: row.delivery_name ?? '',
    deliveryPhone: row.delivery_phone ?? '',
    deliveryAddress: row.delivery_address ?? '',
    receiptUrl: row.receipt_url,
    status: row.status,
    reviewedByAdminId: row.reviewed_by_admin_id,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  }
}

function mapRemittance(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    installmentPlanId: row.installment_plan_id,
    amountNgn: row.amount_ngn,
    receiptUrl: row.receipt_url,
    status: row.status,
    tokenRequested: Boolean(row.token_requested),
    issuedToken: row.issued_token === null || row.issued_token === undefined ? null : Number(row.issued_token),
    createdAt: row.created_at,
  }
}

function mapItemClaim(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    planId: row.plan_id,
    userId: row.user_id,
    catalogItemId: row.catalog_item_id,
    status: row.status,
    requestedAt: row.requested_at,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  }
}

function parseSizeOptions(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function mapCatalogItem(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    category: row.category,
    brand: row.brand,
    model: row.model,
    inchesOrSize: row.inches_or_size,
    condition: row.condition,
    priceNgn: row.price_ngn,
    specs: row.specs,
    color: row.color ?? null,
    description: row.description ?? null,
    sizeOptions: parseSizeOptions(row.size_options),
    imageUrl: row.image_url,
    inStock: row.in_stock,
    createdAt: row.created_at,
  }
}

function mapProfile(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null
  return {
    userId: row.user_id,
    gender: row.gender ?? '',
    dateOfBirth: row.date_of_birth ?? '',
    phoneNumber: row.phone_number ?? '',
    residentialAddress: row.residential_address ?? '',
    stateOfOrigin: row.state_of_origin ?? '',
    maritalStatus: row.marital_status ?? '',
    nextOfKinName: row.next_of_kin_name ?? '',
    nextOfKinPhone: row.next_of_kin_phone ?? '',
    nextOfKinRelationship: row.next_of_kin_relationship ?? '',
    bankAccountName: row.bank_account_name ?? '',
    bankName: row.bank_name ?? '',
    bankAccountNumber: row.bank_account_number ?? '',
    agentMarketerCode: row.agent_marketer_code ?? '',
  }
}

async function getSetting(db: SupabaseClient, key: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await db.from('app_settings').select('*').eq('key', key).maybeSingle()
  if (error) throw error
  return data
}

async function getStoredFile(db: SupabaseClient, path: string): Promise<Blob | null> {
  const { data, error } = await db.storage.from('uploads').download(path)
  if (error) return null
  return data
}

const CUSTOMER_SERVICE_CONTACT = {
  companyName: 'Gastine Supa Trade Limited',
  phones: [
    { label: 'Customer Care Phone 1', number: '08108624996' },
    { label: 'Customer Care Phone 2', number: '08103255249' },
  ],
  email: { label: 'Email (Gmail)', address: 'gastinesupatrade@gmail.com' },
}

const tokenPlans = [
  { id: 'starter', name: 'Starter', tokens: 10, amountNgn: 2000 },
  { id: 'plus', name: 'Plus', tokens: 30, amountNgn: 5000 },
  { id: 'pro', name: 'Pro', tokens: 75, amountNgn: 10000 },
]

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phoneNumber: z.string().trim().regex(/^\+?[0-9()\-\s]{8,20}$/),
  email: z.string().email(),
  residentialAddress: z.string().trim().min(5).max(300),
  username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9._-]+$/).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().min(8).max(128),
  agentMarketerCode: z.string().optional(),
  accountType: z.enum(['CUSTOMER', 'AGENT']).default('CUSTOMER'),
  agentCode: z.string().optional(),
}).strict().refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match.',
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

const profileUpdateSchema = z.object({
  avatarUrl: z.union([z.string().url().max(2048), z.literal('')]).optional(),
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
}).strict().refine((value) => Object.keys(value).length > 0)

const loginSchema = z.object({
  identifier: z.string().max(256).optional(),
  email: z.string().max(256).optional(),
  password: z.string().max(128).optional(),
}).strict()

const emailSchema = z.object({ email: z.string().email().max(254) }).strict()
const newPasswordSchema = z.object({ newPassword: z.string().min(8).max(128) }).strict()
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
}).strict()
const unlockSchema = z.object({ pin: z.string().min(1).max(16) }).strict()
const planClaimSchema = z.object({ planId: z.string().regex(/^[0-9a-f-]{36}$/i) }).strict()
const withdrawalSchema = z.object({
  type: z.enum(['ITEM', 'CASH', 'SPECIAL_ACCOUNT']),
  amountNgn: z.number().int().positive().max(100_000_000),
  catalogItemId: z.string().regex(/^[0-9a-f-]{36}$/i).nullable().optional(),
}).strict()
const decisionSchema = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).strict()
const releaseDecisionSchema = z.object({ decision: z.enum(['RELEASED', 'REJECTED']) }).strict()
const claimStatusSchema = z.object({ status: z.enum(['CLAIMED', 'REJECTED']) }).strict()
const payoutSchema = z.object({ amountNgn: z.number().int().positive().max(100_000_000) }).strict()
const pinAssignSchema = z.object({
  action: z.enum(['ASSIGN', 'REVOKE']),
  userId: z.string().regex(/^[0-9a-f-]{36}$/i).optional(),
}).strict()
const pinCreateSchema = z.object({ userId: z.string().regex(/^[0-9a-f-]{36}$/i) }).strict()
const specialDeductSchema = z.object({
  userId: z.string().regex(/^[0-9a-f-]{36}$/i),
  amountNgn: z.number().int().positive().max(100_000_000),
  reason: z.string().max(200).optional(),
}).strict()
const adminUserPatchSchema = z.object({
  tokenBalance: z.number().int().nonnegative().optional(),
  role: z.enum(['USER', 'CUSTOMER', 'AGENT', 'ADMIN']).optional(),
  activationStatus: z.enum(['UNPAID', 'PENDING_APPROVAL', 'APPROVED']).optional(),
}).strict()
const notificationsReadSchema = z.object({
  ids: z.array(z.string().max(64)).min(1).max(200),
}).strict()
const notificationCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(2000),
}).strict()
const marqueeSchema = z.object({
  enabled: z.boolean(),
  message: z.string().max(500),
}).strict()
const termsSchema = z.object({ content: z.string().min(10).max(20000) }).strict()
const bankSchema = z.object({
  bankName: z.string().trim().min(2).max(100),
  accountName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().regex(/^\d{10}$/),
}).strict()
const webhookSchema = z.object({
  eventId: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  paymentReference: z.string().min(1).max(200).optional(),
  status: z.enum(['processed', 'failed', 'ignored']).optional(),
}).strict()

type UploadedMedia = {
  publicId: string
  provider: 'supabase' | 'cloudinary'
  resourceType: string
  format: string
  bytes: number
  url: string
  storedPath: string | null
}

type MediaAssetInput = {
  publicId: string
  provider: 'supabase' | 'cloudinary'
  resourceType: string
  format: string
  bytes: number
  ownerId: string
  kind: 'receipt' | 'catalog' | 'avatar'
  storedPath: string | null
  url: string
  originalName: string | null
}

async function recordMediaAsset(db: SupabaseClient, asset: MediaAssetInput): Promise<void> {
  const { error } = await db.from('media_assets').insert({
    id: uuid(),
    public_id: asset.publicId,
    provider: asset.provider,
    resource_type: asset.resourceType,
    format: asset.format,
    bytes: asset.bytes,
    owner_id: asset.ownerId,
    kind: asset.kind,
    stored_path: asset.storedPath,
    url: asset.url,
    original_name: asset.originalName,
    created_at: nowIso(),
  })
  if (error) throw error
}

function cloudinaryConfig(): { cloudName: string; apiKey: string; apiSecret: string } {
  const cloudName = (Deno.env.get('CLOUDINARY_CLOUD_NAME') ?? '').trim()
  const apiKey = (Deno.env.get('CLOUDINARY_API_KEY') ?? '').trim()
  const apiSecret = (Deno.env.get('CLOUDINARY_API_SECRET') ?? '').trim()
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError('Image storage is not configured.', 503, 'UPLOAD_UNAVAILABLE')
  }
  return { cloudName, apiKey, apiSecret }
}

async function uploadToCloudinary(
  bytes: Uint8Array,
  detected: DetectedFile,
  ownerId: string,
  kind: 'catalog' | 'avatar' | 'receipt',
): Promise<UploadedMedia> {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig()
  const label = kind === 'avatar' ? 'Profile picture' : kind === 'receipt' ? 'Receipt' : 'Product image'
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const folder = `fairbuy/${kind}`
  const publicId = crypto.randomUUID()
  const isPdf = detected.mime === 'application/pdf'
  const params: Record<string, string> = {
    folder,
    public_id: publicId,
    timestamp,
    overwrite: 'false',
    discard_original_filename: 'true',
  }
  // Do not send a separate 'flags' field here: Cloudinary leaves it out of its
  // string-to-sign, so signing it makes every upload fail with 401 Invalid Signature.
  // PDF receipts do not use image transformations.
  if (!isPdf) {
    params.transformation = 'c_limit,w_1600,q_auto,fl_strip_profile'
  }
  // Sign the exact same sorted key=value pairs that are sent in the form, so the
  // signature can never drift from the payload.
  const signedKeys = Object.keys(params).sort()
  const toSign = signedKeys.map((key) => `${key}=${params[key]}`).join('&')
  const signature = await sha1Hex(`${toSign}${apiSecret}`)
  const form = new FormData()
  for (const key of signedKeys) form.append(key, params[key])
  form.append('api_key', apiKey)
  form.append('signature', signature)
  form.append(
    'file',
    new Blob([bytes], { type: detected.mime }),
    `${publicId}${detected.ext}`,
  )
  let response: Response
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: form,
    })
  } catch (issue) {
    const detail = issue instanceof Error ? issue.message.replace(/\s+/g, ' ').slice(0, 200) : 'network error'
    console.error(`Cloudinary upload request failed: kind=${kind} error=${detail}`)
    throw new HttpError('Image storage is unavailable. Please try again.', 503, 'UPLOAD_UNAVAILABLE')
  }
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok || !payload) {
    const providerError = payload && typeof payload.error === 'object' && payload.error
      ? payload.error as Record<string, unknown>
      : null
    const providerCode = providerError && typeof providerError.http_code === 'number' ? providerError.http_code : null
    const providerMessage = providerError && typeof providerError.message === 'string'
      ? providerError.message.replace(/\s+/g, ' ').slice(0, 200)
      : ''
    console.error(
      `Cloudinary upload rejected: kind=${kind} status=${response.status} http_code=${providerCode ?? 'none'} message=${providerMessage || 'none'}`,
    )
    const failureStatus = providerCode ?? response.status
    if (failureStatus === 400 || failureStatus === 422) {
      throw new HttpError(
        kind === 'receipt' ? 'Receipt could not be accepted as a valid file.' : `${label} could not be accepted as a valid image.`,
        400,
        'INVALID_IMAGE',
      )
    }
    if (failureStatus === 401 || failureStatus === 403) {
      throw new HttpError('Image storage is not configured correctly. Please contact support.', 503, 'UPLOAD_UNAVAILABLE')
    }
    if (failureStatus === 413) {
      throw new HttpError(`${label} is too large to upload.`, 400, 'IMAGE_TOO_LARGE')
    }
    if (failureStatus === 429) {
      throw new HttpError('Image storage is busy. Please try again in a moment.', 503, 'UPLOAD_BUSY')
    }
    throw new HttpError(`${label} could not be saved to image storage. Please try again.`, 502, 'UPLOAD_FAILED')
  }
  const secureUrl = typeof payload.secure_url === 'string' ? payload.secure_url : ''
  if (!secureUrl.startsWith('https://')) {
    console.error(`Cloudinary upload response missing secure_url: kind=${kind} status=${response.status}`)
    throw new HttpError(`${label} upload did not complete. Please try again.`, 502, 'UPLOAD_FAILED')
  }
  const storedPublicId = typeof payload.public_id === 'string' ? payload.public_id : `${folder}/${publicId}`
  const format = typeof payload.format === 'string' && payload.format ? payload.format : detected.ext.replace('.', '')
  const storedBytes = typeof payload.bytes === 'number' && payload.bytes > 0 ? payload.bytes : bytes.byteLength
  const deliveredUrl = isPdf
    ? `https://res.cloudinary.com/${cloudName}/image/upload/${storedPublicId}.${format}`
    : `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto/${storedPublicId}.${format}`
  return {
    publicId: storedPublicId,
    provider: 'cloudinary',
    resourceType: typeof payload.resource_type === 'string' ? payload.resource_type : 'image',
    format,
    bytes: storedBytes,
    url: deliveredUrl,
    storedPath: null,
  }
}

async function deleteCloudinaryAsset(publicId: string): Promise<void> {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig()
  const timestamp = Math.floor(Date.now() / 1000).toString()
  const params: Record<string, string> = { public_id: publicId, timestamp }
  const toSign = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('&')
  const signature = await sha1Hex(`${toSign}${apiSecret}`)
  const form = new FormData()
  for (const [key, value] of Object.entries(params)) form.append(key, value)
  form.append('api_key', apiKey)
  form.append('signature', signature)
  await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
    method: 'POST',
    body: form,
  })
}

async function isAllowedCatalogImageUrl(
  db: SupabaseClient,
  value: string,
  currentImageUrl?: string | null,
): Promise<boolean> {
  if (!value) return true
  if (currentImageUrl && value === currentImageUrl) return true
  if (/^\/api\/catalog\/images\/[\da-f-]{36}\.(jpg|png|webp)$/i.test(value)) return true
  let cloudName = ''
  try { cloudName = cloudinaryConfig().cloudName } catch { return false }
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`
  if (!value.startsWith(prefix)) return false
  const { data, error } = await db
    .from('media_assets')
    .select('id')
    .eq('provider', 'cloudinary')
    .eq('kind', 'catalog')
    .eq('url', value)
    .maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function isAllowedAvatarUrl(db: SupabaseClient, userId: string, value: string): Promise<boolean> {
  if (!value) return true
  let cloudName = ''
  try { cloudName = cloudinaryConfig().cloudName } catch { return false }
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`
  if (!value.startsWith(prefix)) return false
  const { data, error } = await db
    .from('media_assets')
    .select('id')
    .eq('provider', 'cloudinary')
    .eq('kind', 'avatar')
    .eq('owner_id', userId)
    .eq('url', value)
    .maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function readWebhookRawBody(req: Request): Promise<Uint8Array> {
  return readBodyBytes(req, MAX_JSON_BYTES)
}

function normalizeRequestPath(pathname: string): string {
  const prefixes = ['/functions/v1/api', '/functions/v1', '/api']
  let route = `/${pathname.split('/').filter(Boolean).join('/')}`
  let previousRoute: string
  do {
    previousRoute = route
    const prefix = prefixes.find((candidate) =>
      route === candidate || route.startsWith(`${candidate}/`)
    )
    if (prefix) route = route.slice(prefix.length) || '/'
  } while (route !== previousRoute)

  const normalizedPath = `/${route.split('/').filter(Boolean).join('/')}`
  return normalizedPath === '/' ? '/' : normalizedPath.replace(/\/+$/, '')
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = corsHeadersFor(req)
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, ...securityHeaders } })
  }

  const requestId = crypto.randomUUID()
  const url = new URL(req.url)
  const path = normalizeRequestPath(url.pathname)
  const json = (
    body: unknown,
    status = 200,
    extraHeaders: Record<string, string> = {},
  ): Response => jsonResponse(cors, body, status, extraHeaders)
  const fail = (message: string, status: number, code?: string): Response =>
    json(code ? { error: message, code } : { error: message }, status)
  const rateLimited = (state: RateLimitState): Response => {
    const minutes = Math.max(1, Math.ceil(state.retryAfterSeconds / 60))
    return json(
      {
        error: `Too many attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`,
        code: 'RATE_LIMITED',
        stage: state.stage,
        retryAfterSeconds: state.retryAfterSeconds,
        lockedUntil: state.lockedUntil,
      },
      429,
      { 'Retry-After': String(Math.max(1, state.retryAfterSeconds)) },
    )
  }

  try {
    const db = adminDb()

    // ---------- health ----------
    if (path === '/health' && req.method === 'GET') {
      return json({ status: 'ok' })
    }

    // ---------- public settings ----------
    if (path === '/settings/terms' && req.method === 'GET') {
      const setting = await getSetting(db, 'TERMS_AND_CONDITIONS')
      if (!setting) return fail('Terms and conditions are not configured yet.', 503)
      return json({ content: setting.content, updatedAt: setting.updated_at })
    }
    if (path === '/settings/activation-bank' && req.method === 'GET') {
      const setting = await getSetting(db, 'ACTIVATION_BANK_DETAILS')
      if (!setting) return fail('Activation bank details are not configured yet.', 503)
      try {
        return json(JSON.parse(setting.content))
      } catch {
        return fail('Activation bank details are misconfigured.', 503)
      }
    }
    if (path === '/settings/contact' && req.method === 'GET') {
      const setting = await getSetting(db, 'CUSTOMER_SERVICE_CONTACT')
      return json(setting ? JSON.parse(setting.content) : CUSTOMER_SERVICE_CONTACT)
    }

    // ---------- catalog (public read) ----------
    if (path === '/catalog' && req.method === 'GET') {
      const category = url.searchParams.get('category') ?? undefined
      const pageSize = 100
      const rows: Record<string, unknown>[] = []
      for (let offset = 0; ; ) {
        let query = db.from('catalog_items').select('*', { count: 'exact' })
        if (category) query = query.eq('category', category)
        const { data, error, count } = await query
          .order('category')
          .order('brand')
          .order('id')
          .range(offset, offset + pageSize - 1)
        if (error) throw error
        const page = (data ?? []) as Record<string, unknown>[]
        if (page.length === 0) break
        rows.push(...page)
        offset += page.length
        if (count !== null && offset >= count) break
        if (count === null && page.length < pageSize) break
      }
      return json({ items: rows.map(mapCatalogItem) })
    }

    // ---------- auth ----------
        const isRegisterRoute = path === '/auth/register' && req.method === 'POST'
    if (isRegisterRoute) {
      const registerBody = await readJson(req) as Record<string, unknown>
      const registerRateKey = rateLimitKey('register', req, normalizedIdentifier(registerBody?.email))
      const registerLimit = await rateLimitCheck(db, registerRateKey)
      if (registerLimit.blocked) return rateLimited(registerLimit)
      const parsed = registerSchema.safeParse(registerBody)
      if (!parsed.success) {
        await rateLimitFailure(db, registerRateKey)
        const fieldLabels: Record<string, string> = {
          fullName: 'full name', gender: 'gender', dateOfBirth: 'date of birth',
          phoneNumber: 'phone number', email: 'email address',
          residentialAddress: 'residential address', stateOfOrigin: 'state of origin',
          maritalStatus: 'marital status', nextOfKinName: 'next of kin name',
          nextOfKinPhone: 'next of kin phone number', nextOfKinRelationship: 'next of kin relationship',
          bankAccountName: 'bank account name', bankName: 'bank name',
          bankAccountNumber: 'bank account number (must be 10 digits)',
          username: 'username (letters, numbers, dots, dashes only)',
          password: 'password (at least 8 characters)', confirmPassword: 'confirm password',
          agentMarketerCode: 'agent/marketer code (four or five digits)',
        }
        const problems = parsed.error.issues
          .map((issue) =>
            issue.path.length > 0
              ? fieldLabels[String(issue.path[0])] ?? String(issue.path[0])
              : issue.message,
          )
        const unique = Array.from(new Set(problems))
        const message = unique.length
          ? unique.map((line) => (line.endsWith('.') ? line : `Please check the ${line}.`)).join(' ')
          : 'Check the registration details and make sure both password fields match.'
        return fail(message, 400)
      }
      const registerLimitAfterParse = await rateLimitCheck(db, registerRateKey)
      if (registerLimitAfterParse.blocked) return rateLimited(registerLimitAfterParse)
      const registration = parsed.data
      const email = registration.email.trim().toLowerCase()
      let allocatedAgentCode: string | null = null

      let referringAgent: { id: string } | null = null
      if (registration.agentMarketerCode && registration.agentMarketerCode !== '0000') {
        const { data } = await db
          .from('users')
          .select('id')
          .eq('agent_code', registration.agentMarketerCode)
          .eq('role', 'AGENT')
          .maybeSingle()
        referringAgent = data
        if (!referringAgent) {
          await rateLimitFailure(db, registerRateKey)
          return fail('Agent/Marketer Code is not registered.', 400)
        }
      }
      if (registration.accountType === 'AGENT') {
        // Agents skip the ₦2,000 activation; their unique 5-digit referral
        // code is generated here and reserved before the account is created.
        let agentCode = ''
        for (let attempt = 0; attempt < 40; attempt++) {
          const candidate = String(10000 + randomIndex(90000))
          const { data: taken } = await db
            .from('users')
            .select('id')
            .eq('agent_code', candidate)
            .maybeSingle()
          if (!taken) {
            agentCode = candidate
            break
          }
        }
        if (!agentCode) return fail('Could not allocate a referral code. Please try again.', 500)
        allocatedAgentCode = agentCode
      }
      const [{ data: existingEmail }, { data: existingUsername }] = await Promise.all([
        db.from('users').select('id').eq('email', email).maybeSingle(),
        db.from('users').select('id').eq('username', registration.username).maybeSingle(),
      ])
      const existing = existingEmail ?? existingUsername
      if (existing) {
        await rateLimitFailure(db, registerRateKey)
        return fail('An account with this email or username already exists.', 409)
      }

      const userId = uuid()
      let acCode = ''
      for (let attempt = 0; attempt < 40; attempt++) {
        const candidate = `AC-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`
        const { data: taken } = await db
          .from('users')
          .select('id')
          .eq('ac_code', candidate)
          .maybeSingle()
        if (!taken) {
          acCode = candidate
          break
        }
      }
      if (!acCode) return fail('Could not allocate a customer account code. Please try again.', 500)
      const { data: user, error: userError } = await db
        .from('users')
        .insert({
          id: userId,
          full_name: registration.fullName,
          email,
          username: registration.username,
          password_hash: await hash(registration.password, 12),
          role: registration.accountType === 'AGENT' ? 'AGENT' : 'CUSTOMER',
          activation_status: registration.accountType === 'AGENT' ? 'APPROVED' : 'UNPAID',
          token_balance: 0,
          agent_code: allocatedAgentCode,
          ac_code: acCode,
          commission_balance_ngn: 0,
          monthly_charge_due_at: null,
          created_at: nowIso(),
        })
        .select()
        .single()
      if (userError || !user) throw userError ?? new Error('User insert failed')
      const { error: profileError } = await db.from('customer_profiles').insert({
        user_id: userId,
        gender: '',
        date_of_birth: '',
        phone_number: registration.phoneNumber,
        residential_address: registration.residentialAddress,
        state_of_origin: '',
        marital_status: '',
        next_of_kin_name: '',
        next_of_kin_phone: '',
        next_of_kin_relationship: '',
        bank_account_name: '',
        bank_name: '',
        bank_account_number: '',
        agent_marketer_code: registration.agentMarketerCode ?? '',
      })
      if (profileError) throw profileError
      await rateLimitReset(db, registerRateKey)
      return json({
        token: await createToken({ userId, role: user.role }),
        user: mapUser(user),
      }, 201)
    }

    const isAdminLoginRoute = path === '/admin/login' && req.method === 'POST'
    const isUserLoginRoute = path === '/auth/login' && req.method === 'POST'
    if (isAdminLoginRoute || isUserLoginRoute) {
      const adminOnly = isAdminLoginRoute
      if (!JWT_SECRET) return fail('Sign-in is temporarily unavailable.', 503)
      const rawBody = await readJson(req)
      const parsedLogin = loginSchema.safeParse(rawBody)
      const body = (parsedLogin.success ? parsedLogin.data : {}) as { identifier?: string; email?: string; password?: string }
      const password = body.password ?? ''
      const identifier = (body.identifier ?? body.email ?? '').trim().toLowerCase()
      const loginRateKey = rateLimitKey(adminOnly ? 'admin-login' : 'login', req, identifier)
      const loginLimit = await rateLimitCheck(db, loginRateKey)
      if (loginLimit.blocked) return rateLimited(loginLimit)
      if (!parsedLogin.success) {
        await rateLimitFailure(db, loginRateKey)
        return fail(adminOnly ? 'Enter a valid email address and password.' : 'Enter your email address or username.', 400)
      }
      if (!identifier || !password) {
        return fail(adminOnly ? 'Enter a valid email address and password.' : 'Enter your email address or username.', 400)
      }
      if (!/^[a-z0-9._+@-]{1,254}$/.test(identifier)) {
        await rateLimitFailure(db, loginRateKey)
        return fail('Email/username or password is incorrect.', 401)
      }
      let userQuery = db.from('users').select('*')
      if (adminOnly) {
        userQuery = userQuery.eq('email', identifier)
      } else {
        const { data: byEmail, error: byEmailError } = await db.from('users').select('*').eq('email', identifier).maybeSingle()
        if (byEmailError) throw byEmailError
        if (byEmail) {
          userQuery = userQuery.eq('email', identifier)
        } else {
          userQuery = userQuery.eq('username', identifier)
        }
      }
      const { data: user, error: loginError } = await userQuery.maybeSingle()
      if (loginError) throw loginError
      if (!user || !(await compare(password, user.password_hash))) {
        await rateLimitFailure(db, loginRateKey)
        return fail('Email/username or password is incorrect.', 401)
      }
      if (adminOnly && user.role !== 'ADMIN') {
        await rateLimitFailure(db, loginRateKey)
        return fail('This account does not have administrator access.', 403)
      }
      await rateLimitReset(db, loginRateKey)
      const signedInAt = new Date().toISOString()
      if (!adminOnly) {
        const { data: welcome, error: welcomeLookupError } = await db
          .from('notifications')
          .select('id')
          .eq('user_id', user.id)
          .eq('title', 'Welcome')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (welcomeLookupError) throw welcomeLookupError
        if (welcome) {
          const { error: welcomeUpdateError } = await db
            .from('notifications')
            .update({
              body: 'You are welcome to Fair-buy',
              created_at: signedInAt,
              updated_at: signedInAt,
            })
            .eq('id', welcome.id)
          if (welcomeUpdateError?.code === '42703' || welcomeUpdateError?.code === 'PGRST204') {
            const { error: legacyWelcomeUpdateError } = await db
              .from('notifications')
              .update({ body: 'You are welcome to Fair-buy', created_at: signedInAt })
              .eq('id', welcome.id)
            if (legacyWelcomeUpdateError) throw legacyWelcomeUpdateError
          } else if (welcomeUpdateError) {
            throw welcomeUpdateError
          }
        } else {
          const { error: welcomeInsertError } = await db
            .from('notifications')
            .insert({
              id: uuid(),
              user_id: user.id,
              title: 'Welcome',
              body: 'You are welcome to Fair-buy',
              read_at: null,
              created_at: signedInAt,
            })
          if (welcomeInsertError) throw welcomeInsertError
        }
      }
      const token = await createToken({ userId: user.id, role: user.role, signedInAt })
      const mappedUser = mapUser(user)
      return json({
        token,
        user: mappedUser,
        ...(adminOnly ? {
          session: {
            access_token: token,
            user: mappedUser,
            signed_in_at: signedInAt,
          },
        } : {}),
        timestamp: signedInAt,
        signed_in_at: signedInAt,
      })
    }

    if (path === '/auth/ensure-password-recovery-user' && req.method === 'POST') {
      const rawBody = await readJson(req)
      const parsed = emailSchema.safeParse(rawBody)
      const email = parsed.success ? parsed.data.email.trim().toLowerCase() : ''
      const recoveryRateKey = rateLimitKey('password-recovery', req, email)
      const recoveryLimit = await rateLimitCheck(db, recoveryRateKey)
      if (recoveryLimit.blocked) return rateLimited(recoveryLimit)
      if (!parsed.success || !email) {
        return fail('Enter your registered email address.', 400)
      }
      const { data: user, error: userError } = await db
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle()
      if (userError) throw userError
      if (!user) {
        await rateLimitFailure(db, recoveryRateKey)
        return fail('No Fair Buy account uses that email address.', 404)
      }

      const authAdmin = adminDb()
      const { data: authUsers, error: listError } = await authAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 })
      if (listError) throw listError
      if (!authUsers.users.some((authUser) => authUser.email?.toLowerCase() === email)) {
        const { error: createError } = await authAdmin.auth.admin.createUser({
          email,
          password: crypto.randomUUID(),
          email_confirm: true,
        })
        if (createError && createError.code !== 'email_exists') {
          await rateLimitFailure(db, recoveryRateKey)
          return fail('The password recovery account could not be prepared. Please try again.', 500)
        }
      }
      await rateLimitReset(db, recoveryRateKey)
      return json({ ok: true })
    }

    if (path === '/auth/reset-password' && req.method === 'POST') {
      const accessToken = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
      const resetRateKey = rateLimitKey('password-reset', req)
      const resetLimit = await rateLimitCheck(db, resetRateKey)
      if (resetLimit.blocked) return rateLimited(resetLimit)
      if (!accessToken) {
        await rateLimitFailure(db, resetRateKey)
        return fail('The password recovery session is invalid.', 401)
      }
      const rawBody = await readJson(req)
      const parsed = newPasswordSchema.safeParse(rawBody)
      if (!parsed.success) {
        return fail('Your new password must be between 8 and 128 characters.', 400)
      }
      const newPassword = parsed.data.newPassword
      const authAdmin = adminDb()
      const { data: authData, error: authError } = await authAdmin.auth.getUser(accessToken)
      if (authError || !authData.user?.email) {
        await rateLimitFailure(db, resetRateKey)
        return fail('The password recovery session has expired. Request a new link.', 401)
      }
      const email = authData.user.email.trim().toLowerCase()
      const { data: user, error: userError } = await db
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle()
      if (userError) throw userError
      if (!user) return fail('The Fair Buy account could not be found.', 404)
      const { error: updateError } = await db
        .from('users')
        .update({ password_hash: await hash(newPassword, 12) })
        .eq('id', user.id)
      if (updateError) {
        return fail('Your password was updated in authentication but could not be synced. Please try again.', 500)
      }
      await rateLimitReset(db, resetRateKey)
      return json({ ok: true })
    }

    if (path === '/settings/christmas-marquee' && req.method === 'GET') {
      const setting = await getSetting(db, 'CHRISTMAS_MARQUEE_CONFIG')
      return json({ content: setting?.content ?? '' })
    }

    // ---------- everything below requires auth ----------
    const claims = await verifyAuth(req.headers.get('authorization'), db)

    if (path.startsWith('/admin/') && path !== '/admin/login') {
      const gateKey = rateLimitKey('admin-gate', req, undefined, claims?.userId)
      const gateLimit = await rateLimitCheck(db, gateKey)
      if (gateLimit.blocked) return rateLimited(gateLimit)
      if (!claims || claims.role !== 'ADMIN') {
        await rateLimitFailure(db, gateKey)
        return fail('Administrator access is required.', 403)
      }
      await rateLimitReset(db, gateKey)
    }

    if (path === '/auth/me' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data: user, error: userError } = await db.from('users').select('*').eq('id', claims.userId).maybeSingle()
      if (userError) throw userError
      if (!user) return fail('Account no longer exists.', 401)
      const { data: profile, error: profileError } = await db
        .from('customer_profiles')
        .select('*')
        .eq('user_id', claims.userId)
        .maybeSingle()
      if (profileError) throw profileError
      return json({ user: mapUser(user), customerProfile: mapProfile(profile) })
    }

    if (path === '/auth/profile' && req.method === 'PATCH') {
      if (!claims) return fail('Authentication required.', 401)
      const parsed = profileUpdateSchema.safeParse(await readJson(req))
      if (!parsed.success) return fail('Check the profile details and try again.', 400)
      if (parsed.data.avatarUrl) {
        const allowed = await isAllowedAvatarUrl(db, claims.userId, parsed.data.avatarUrl)
        if (!allowed) return fail('Upload your profile picture through the app before saving it.', 400, 'INVALID_MEDIA_URL')
      }
      const updates: Record<string, unknown> = {}
      const fieldMap: Record<string, string> = {
        gender: 'gender',
        dateOfBirth: 'date_of_birth',
        phoneNumber: 'phone_number',
        residentialAddress: 'residential_address',
        stateOfOrigin: 'state_of_origin',
        maritalStatus: 'marital_status',
        nextOfKinName: 'next_of_kin_name',
        nextOfKinPhone: 'next_of_kin_phone',
        nextOfKinRelationship: 'next_of_kin_relationship',
        bankAccountName: 'bank_account_name',
        bankName: 'bank_name',
        bankAccountNumber: 'bank_account_number',
      }
      for (const [key, value] of Object.entries(parsed.data)) {
        if (key !== 'avatarUrl') updates[fieldMap[key]] = value
      }
      const { data: existingProfile, error: existingProfileError } = await db
        .from('customer_profiles')
        .select('*')
        .eq('user_id', claims.userId)
        .maybeSingle()
      if (existingProfileError) throw existingProfileError
      let profile = existingProfile
      if (!existingProfile || Object.keys(updates).length > 0) {
        const profileValues = {
          user_id: claims.userId,
          gender: '',
          date_of_birth: '',
          phone_number: '',
          residential_address: '',
          state_of_origin: '',
          marital_status: '',
          next_of_kin_name: '',
          next_of_kin_phone: '',
          next_of_kin_relationship: '',
          bank_account_name: '',
          bank_name: '',
          bank_account_number: '',
          agent_marketer_code: '',
          ...updates,
        }
        const profileWrite = existingProfile
          ? await db
            .from('customer_profiles')
            .update(updates)
            .eq('user_id', claims.userId)
            .select()
            .single()
          : await db
            .from('customer_profiles')
            .insert(profileValues)
            .select()
            .single()
        if (profileWrite.error) throw profileWrite.error
        profile = profileWrite.data
      }
      if (!profile) return fail('Customer profile not found.', 404)
      let user: Record<string, unknown> | null = null
      if (parsed.data.avatarUrl !== undefined) {
        const { data: updatedUser, error: userError } = await db
          .from('users')
          .update({ avatar_url: parsed.data.avatarUrl || null })
          .eq('id', claims.userId)
          .select()
          .maybeSingle()
        if (userError) throw userError
        user = updatedUser
      }
      return json({ customerProfile: mapProfile(profile), user: user ? mapUser(user) : undefined })
    }

    if (path === '/auth/change-password' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      if (claims.role !== 'ADMIN') return fail('Administrator access is required.', 403)
      const changeRateKey = rateLimitKey('change-password', req, undefined, claims.userId)
      const changeLimit = await rateLimitCheck(db, changeRateKey)
      if (changeLimit.blocked) return rateLimited(changeLimit)
      const parsed = changePasswordSchema.safeParse(await readJson(req))
      if (!parsed.success) {
        return fail('Enter your current password and a new password of at least 8 characters.', 400)
      }
      const { currentPassword, newPassword } = parsed.data
      const { data: user } = await db
        .from('users')
        .select('password_hash')
        .eq('id', claims.userId)
        .maybeSingle()
      if (!user) return fail('Account no longer exists.', 401)
      if (!(await compare(currentPassword, user.password_hash))) {
        await rateLimitFailure(db, changeRateKey)
        return fail('Your current password is incorrect.', 401)
      }
      const { error: updateError } = await db
        .from('users')
        .update({ password_hash: await hash(newPassword, 12) })
        .eq('id', claims.userId)
      if (updateError) return fail('Your password could not be changed. Please try again.', 500)
      await rateLimitReset(db, changeRateKey)
      return json({ ok: true })
    }

    if (path === '/agent/summary' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      if (claims.role !== 'AGENT') return fail('Agent dashboard access is required.', 403)
      const { data: commissions, error: commissionsError } = await db
        .from('agent_commissions')
        .select('id, amount_ngn, created_at, users!agent_commissions_agent_id_fkey(id), customer:users!agent_commissions_user_id_fkey(full_name)')
        .eq('agent_id', claims.userId)
        .order('created_at', { ascending: false })
      if (commissionsError) throw commissionsError
      const { data: agent } = await db
        .from('users')
        .select('agent_code, commission_balance_ngn')
        .eq('id', claims.userId)
        .maybeSingle()
      const { data: referred, error: referredError } = await db
        .from('customer_profiles')
        .select('user_id, users!customer_profiles_user_id_fkey(full_name, activation_status, created_at)')
        .eq('agent_marketer_code', agent?.agent_code ?? '')
      if (referredError) throw referredError
      return json({
        agentCode: agent?.agent_code ?? null,
        commissionBalanceNgn: agent?.commission_balance_ngn ?? 0,
        totalEarnedNgn: (commissions ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0),
        commissions: (commissions ?? []).map((row: Record<string, unknown>) => ({
          id: row.id,
          amountNgn: row.amount_ngn,
          createdAt: row.created_at,
          customerName: (row.customer as Record<string, unknown> | null)?.full_name ?? null,
        })),
        referredCustomers: (referred ?? []).map((row: Record<string, unknown>) => {
          const customer = row.users as Record<string, unknown> | null
          return {
            userId: row.user_id,
            fullName: customer?.full_name ?? null,
            activationStatus: customer?.activation_status ?? null,
            joinedAt: customer?.created_at ?? null,
          }
        }),
      })
    }

    if (path === '/special-account' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data: user } = await db
        .from('users')
        .select('special_account_unlocked')
        .eq('id', claims.userId)
        .maybeSingle()
      if (!user) return fail('User account not found.', 404)
      if (!user.special_account_unlocked) {
        return json({ unlocked: false, balanceNgn: 0, transactions: [] })
      }
      const { data: transactions, error } = await db
        .from('special_account_transactions')
        .select('id, installment_remittance_id, amount_ngn, created_at')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      const rows = transactions ?? []
      // The balance is shared by all users, so sum all amounts without returning other users' rows.
      const { data: balanceRows, error: balanceError } = await db
        .from('special_account_transactions')
        .select('amount_ngn')
      if (balanceError) throw balanceError
      const balanceNgn = (balanceRows ?? []).reduce((total: number, row: Record<string, unknown>) => total + Number(row.amount_ngn), 0)
      return json({
        unlocked: true,
        balanceNgn,
        transactions: rows.map((row: Record<string, unknown>) => ({
          id: row.id,
          userId: claims.userId,
          installmentRemittanceId: row.installment_remittance_id,
          amountNgn: Number(row.amount_ngn),
          createdAt: row.created_at,
        })),
      })
    }

    if (path === '/special-account/unlock' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const unlockRateKey = rateLimitKey('special-account-unlock', req, undefined, claims.userId)
      const unlockLimit = await rateLimitCheck(db, unlockRateKey)
      if (unlockLimit.blocked) return rateLimited(unlockLimit)
      const parsedUnlock = unlockSchema.safeParse(await readJson(req))
      if (!parsedUnlock.success) {
        return fail('Enter a 6-character PIN containing letters and numbers.', 400)
      }
      const pin = parsedUnlock.data.pin.trim().toUpperCase()
      if (!/^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}$/.test(pin)) {
        return fail('Enter a 6-character PIN containing letters and numbers.', 400)
      }
      const { data: user } = await db
        .from('users')
        .select('special_account_unlocked')
        .eq('id', claims.userId)
        .maybeSingle()
      if (!user) return fail('User account not found.', 404)
      if (user.special_account_unlocked) {
        await rateLimitReset(db, unlockRateKey)
        return json({ unlocked: true })
      }
      let unlocked = false
      if (SPECIAL_ACCOUNT_CODE && timingSafeEqual(pin, SPECIAL_ACCOUNT_CODE)) {
        unlocked = true
      } else {
        // Claim one unused PIN atomically: check and redemption happen in the same
        // statement, so two concurrent submissions can never share a code.
        const { data: claimed, error: pinError } = await db
          .from('special_account_pins')
          .update({ redeemed_by_user_id: claims.userId, redeemed_at: nowIso() })
          .eq('pin', pin)
          .or(`assigned_user_id.is.null,assigned_user_id.eq.${claims.userId}`)
          .is('redeemed_at', null)
          .is('revoked_at', null)
          .select('id')
          .maybeSingle()
        if (pinError) throw pinError
        unlocked = Boolean(claimed)
      }
      if (!unlocked) {
        await rateLimitFailure(db, unlockRateKey)
        return fail('This access code is invalid, revoked, or already used.', 400)
      }
      await rateLimitReset(db, unlockRateKey)
      const { error: unlockError } = await db
        .from('users')
        .update({ special_account_unlocked: true })
        .eq('id', claims.userId)
      if (unlockError) throw unlockError
      return json({ unlocked: true })
    }

    // ---------- uploads ----------
    const uploadMatch = path.match(/^\/uploads\/([\da-f-]{36}\.(jpg|png|webp|pdf))$/i)
    if (uploadMatch && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const filename = uploadMatch[1]
      const storagePath = `receipts/${filename}`
      const url = `/api/uploads/${filename}`
      const [activation, remittance, tokenPayment, monthlyPayment, planRequest] = await Promise.all([
        db.from('activation_payments').select('user_id').eq('receipt_url', url).maybeSingle(),
        db.from('installment_remittances').select('installment_plans(user_id)').eq('receipt_url', url).maybeSingle(),

        db.from('token_payments').select('user_id').eq('receipt_url', url).maybeSingle(),
        db.from('monthly_payments').select('user_id').eq('receipt_url', url).maybeSingle(),
        db.from('plan_requests').select('user_id').eq('receipt_url', url).maybeSingle(),
      ])
      type OwnerRow = { user_id: string } | null
      const remittanceOwner = (remittance.data as { installment_plans?: { user_id?: string } } | null)?.installment_plans?.user_id
      const owners = [
        activation.data as OwnerRow,
        remittanceOwner ? { user_id: remittanceOwner } : null,
        tokenPayment.data as OwnerRow,
        monthlyPayment.data as OwnerRow,
        planRequest.data as OwnerRow,
      ].filter(Boolean) as { user_id: string }[]
      const ownerId = owners[0]?.user_id
      if (!ownerId || (claims.role !== 'ADMIN' && claims.userId !== ownerId)) {
        return fail('Receipt not found.', 404)
      }
      const file = await getStoredFile(db, storagePath)
      if (!file) return fail('Receipt not found.', 404)
      const receiptName = filename.toLowerCase()
      const receiptType = receiptName.endsWith('.pdf')
        ? 'application/pdf'
        : receiptName.endsWith('.png')
          ? 'image/png'
          : receiptName.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg'
      return new Response(file, {
        headers: {
          ...cors,
          ...securityHeaders,
          'Content-Type': receiptType,
          'Content-Disposition': 'inline',
        },
      })
    }

    const catalogImageMatch = path.match(/^\/catalog\/images\/([\da-f-]{36}\.(jpg|png|webp))$/i)
    if (catalogImageMatch && req.method === 'GET') {
      const file = await getStoredFile(db, `catalog/${catalogImageMatch[1]}`)
      if (!file) return fail('Catalog image not found.', 404)
      const imageName = catalogImageMatch[1].toLowerCase()
      const imageType = imageName.endsWith('.png')
        ? 'image/png'
        : imageName.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg'
      return new Response(file, {
        headers: {
          ...cors,
          ...securityHeaders,
          'Content-Type': imageType,
          'Content-Disposition': 'inline',
        },
      })
    }

    // ---------- server-mediated image uploads ----------
    if (path === '/uploads/image' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const imageUploadRateKey = rateLimitKey('image-upload', req, undefined, claims.userId)
      const imageUploadLimit = await rateLimitCheck(db, imageUploadRateKey)
      if (imageUploadLimit.blocked) return rateLimited(imageUploadLimit)
      const form = await readFormData(req, MAX_IMAGE_BYTES + 64 * 1024)
      assertFormFields(form, ['image', 'kind'])
      const kind = String(form.get('kind') ?? 'catalog')
      if (kind !== 'catalog' && kind !== 'avatar') {
        await rateLimitFailure(db, imageUploadRateKey)
        return fail('Choose a valid image upload type.', 400)
      }
      if (kind === 'catalog' && claims.role !== 'ADMIN') {
        await rateLimitFailure(db, imageUploadRateKey)
        return fail('Administrator access is required.', 403)
      }
      const file = form.get('image')
      if (!(file instanceof File) || file.size === 0) {
        await rateLimitFailure(db, imageUploadRateKey)
        return fail('Choose an image to upload.', 400)
      }
      if (file.size > MAX_IMAGE_BYTES) {
        await rateLimitFailure(db, imageUploadRateKey)
        return fail('Uploaded images must be 5 MB or smaller.', 400)
      }
      const bytes = new Uint8Array(await file.arrayBuffer())
      const detected = detectFileType(bytes)
      const allowedImageMimes = ['image/jpeg', 'image/png', 'image/webp']
      const imageLabel = kind === 'avatar' ? 'Profile picture' : 'Product image'
      if (!detected || !allowedImageMimes.includes(detected.mime) || file.type !== detected.mime) {
        await rateLimitFailure(db, imageUploadRateKey)
        return fail(`${imageLabel} must be a valid JPEG, PNG, or WebP file.`, 400)
      }
      const uploaded = await uploadToCloudinary(bytes, detected, claims.userId, kind)
      try {
        await recordMediaAsset(db, {
          publicId: uploaded.publicId,
          provider: 'cloudinary',
          resourceType: uploaded.resourceType,
          format: uploaded.format,
          bytes: uploaded.bytes,
          ownerId: claims.userId,
          kind,
          storedPath: null,
          url: uploaded.url,
          originalName: sanitizeDisplayName(file.name),
        })
      } catch (assetError) {
        try { await deleteCloudinaryAsset(uploaded.publicId) } catch { /* best effort */ }
        throw assetError
      }
      await rateLimitReset(db, imageUploadRateKey)
      return json({
        imageUrl: uploaded.url,
        asset: {
          publicId: uploaded.publicId,
          resourceType: uploaded.resourceType,
          bytes: uploaded.bytes,
          format: uploaded.format,
          ownerId: claims.userId,
        },
      }, 201)
    }

    // Delete an owned Cloudinary/storage asset by its internal id (never a client public_id).
    const mediaAssetMatch = path.match(/^\/uploads\/assets\/([\da-f-]{36})$/i)
    if (mediaAssetMatch && req.method === 'DELETE') {
      if (!claims) return fail('Authentication required.', 401)
      const assetId = mediaAssetMatch[1]
      const { data: asset, error: assetError } = await db
        .from('media_assets')
        .select('*')
        .eq('id', assetId)
        .maybeSingle()
      if (assetError) throw assetError
      if (!asset || (claims.role !== 'ADMIN' && asset.owner_id !== claims.userId)) {
        return fail('Media asset not found.', 404)
      }
      if (asset.provider === 'cloudinary') {
        // Refuse to delete while a catalog item or profile still references it.
        const [{ data: catalogRef }, { data: userRef }] = await Promise.all([
          db.from('catalog_items').select('id').eq('image_url', asset.url).maybeSingle(),
          db.from('users').select('id').eq('avatar_url', asset.url).maybeSingle(),
        ])
        if (catalogRef || userRef) return fail('This image is still in use.', 409)
        await deleteCloudinaryAsset(String(asset.public_id))
      } else if (asset.provider === 'supabase' && asset.stored_path) {
        const { error: removeError } = await db.storage.from('uploads').remove([String(asset.stored_path)])
        if (removeError) throw removeError
      }
      const { error: deleteError } = await db.from('media_assets').delete().eq('id', asset.id)
      if (deleteError) throw deleteError
      return json({ deleted: true, id: asset.id })
    }

    // ---------- multipart submissions ----------
    if ((path === '/activations/submit' || path === '/monthly-payments/submit' || path === '/tokens/purchase' || path === '/plan-requests') && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const uploadRateKey = rateLimitKey('upload', req, undefined, claims.userId)
      const uploadLimit = await rateLimitCheck(db, uploadRateKey)
      if (uploadLimit.blocked) return rateLimited(uploadLimit)
      const failUpload = async (message: string, status: number, code?: string): Promise<Response> => {
        await rateLimitFailure(db, uploadRateKey)
        return fail(message, status, code)
      }
      const form = await readFormData(req)
      const allowedFormFields = path === '/plan-requests'
        ? ['receipt', 'senderName', 'paymentReference', 'catalogItemId', 'frequency', 'totalPeriods', 'deliveryName', 'deliveryPhone', 'deliveryAddress']
        : ['receipt', 'senderName', 'paymentReference', 'planId']
      assertFormFields(form, allowedFormFields)
      const file = form.get('receipt')
      const senderName = String(form.get('senderName') ?? '').trim()
      const paymentReference = String(form.get('paymentReference') ?? '').trim()
      if (!(file instanceof File) || file.size === 0) {
        await rateLimitFailure(db, uploadRateKey)
        return fail('Enter the sender name and narration, and attach a receipt image.', 400)
      }
      if (file.size > MAX_RECEIPT_BYTES) {
        await rateLimitFailure(db, uploadRateKey)
        return fail('Uploaded images must be 5 MB or smaller.', 400)
      }
      if (senderName.length > 150 || paymentReference.length > 100) {
        await rateLimitFailure(db, uploadRateKey)
        return fail('Enter the sender name and narration, and attach a receipt image.', 400)
      }
      const receiptBytes = new Uint8Array(await file.arrayBuffer())
      const receiptType = detectFileType(receiptBytes)
      const allowedReceiptMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      if (!receiptType || !allowedReceiptMimes.includes(receiptType.mime) || file.type !== receiptType.mime) {
        await rateLimitFailure(db, uploadRateKey)
        return fail('Receipt must be a JPEG, PNG, WebP image, or PDF.', 400)
      }
      const uploaded = await uploadToCloudinary(receiptBytes, receiptType, claims.userId, 'receipt')
      const receiptUrl = uploaded.url
      try {
        await recordMediaAsset(db, {
          publicId: uploaded.publicId,
          provider: 'cloudinary',
          resourceType: uploaded.resourceType,
          format: uploaded.format,
          bytes: uploaded.bytes,
          ownerId: claims.userId,
          kind: 'receipt',
          storedPath: null,
          url: receiptUrl,
          originalName: sanitizeDisplayName(file.name),
        })
      } catch (assetError) {
        try { await deleteCloudinaryAsset(uploaded.publicId) } catch { /* best effort */ }
        throw assetError
      }

      const { data: user } = await db.from('users').select('*').eq('id', claims.userId).maybeSingle()
      if (!user) return fail('User account not found.', 404)

      if (path === '/activations/submit') {
        if (!senderName || senderName.length < 2 || !paymentReference || paymentReference.length < 3) {
          return failUpload('Enter the sender name and narration, and attach a receipt image.', 400)
        }
        if (user.activation_status === 'APPROVED') return failUpload('Your account is already active.', 409)
        if (user.activation_status === 'PENDING_APPROVAL') return failUpload('Your activation receipt is already awaiting review.', 409)
        const { data: duplicateRef } = await db
          .from('activation_payments')
          .select('id')
          .eq('payment_reference', paymentReference)
          .maybeSingle()
        if (duplicateRef) return failUpload('A receipt with this payment reference has already been submitted.', 409)
        const payment = {
          id: uuid(),
          user_id: user.id,
          amount_ngn: 2000,
          sender_name: senderName,
          payment_reference: paymentReference,
          receipt_url: receiptUrl,
          status: 'PENDING',
          reviewed_by_admin_id: null,
          reviewed_at: null,
          created_at: nowIso(),
        }
        const { error: paymentError } = await db.from('activation_payments').insert(payment)
        if (paymentError) throw paymentError
        const { error: statusError } = await db
          .from('users')
          .update({ activation_status: 'PENDING_APPROVAL' })
          .eq('id', user.id)
        if (statusError) throw statusError
        await rateLimitReset(db, uploadRateKey)
        return json({ payment: mapPayment(payment) }, 201)
      }

      if (path === '/monthly-payments/submit') {
        if (!senderName || senderName.length < 2 || !paymentReference || paymentReference.length < 3) {
          return failUpload('Enter the sender name and narration, and attach a receipt image.', 400)
        }
        if (user.activation_status !== 'APPROVED') {
          return failUpload('Activate your account before submitting a monthly payment.', 403)
        }
        if (!user.monthly_charge_due_at || user.monthly_charge_due_at > nowIso()) {
          return failUpload('Your monthly service charge is not due yet.', 409)
        }
        const { data: pending } = await db
          .from('monthly_payments')
          .select('id')
          .eq('user_id', user.id)
          .eq('status', 'PENDING')
          .maybeSingle()
        if (pending) return failUpload('Your monthly payment receipt is already awaiting Admin review.', 409)
        const { data: duplicateRef } = await db
          .from('monthly_payments')
          .select('id')
          .eq('payment_reference', paymentReference)
          .maybeSingle()
        if (duplicateRef) return failUpload('A receipt with this payment reference has already been submitted.', 409)
        const payment = {
          id: uuid(),
          user_id: user.id,
          amount_ngn: 2000,
          sender_name: senderName,
          payment_reference: paymentReference,
          receipt_url: receiptUrl,
          status: 'PENDING',
          reviewed_by_admin_id: null,
          reviewed_at: null,
          created_at: nowIso(),
        }
        const { error: paymentError } = await db.from('monthly_payments').insert(payment)
        if (paymentError) throw paymentError
        await rateLimitReset(db, uploadRateKey)
        return json({ payment: mapPayment(payment) }, 201)
      }

      if (path === '/tokens/purchase') {
        if (user.activation_status !== 'APPROVED') {
          return failUpload('Account activation is required to use this feature.', 403, 'ACTIVATION_REQUIRED')
        }
        const planId = String(form.get('planId') ?? '')
        const plan = tokenPlans.find((candidate) => candidate.id === planId)
        if (!plan) {
          return failUpload('Choose a token plan and provide the sender name and payment reference.', 400)
        }
        if (!senderName || senderName.length < 2 || !paymentReference || paymentReference.length < 2) {
          return failUpload('Choose a token plan and provide the sender name and payment reference.', 400)
        }
        const { data: duplicateRef } = await db
          .from('token_payments')
          .select('id')
          .eq('payment_reference', paymentReference)
          .maybeSingle()
        if (duplicateRef) return failUpload('A receipt with this payment reference has already been submitted.', 409)
        const payment = {
          id: uuid(),
          user_id: claims.userId,
          tokens_purchased: plan.tokens,
          amount_ngn: plan.amountNgn,
          plan_name: plan.name,
          sender_name: senderName,
          payment_reference: paymentReference,
          receipt_url: receiptUrl,
          status: 'PENDING',
          reviewed_by_admin_id: null,
          reviewed_at: null,
          created_at: nowIso(),
        }
        const { error: paymentError } = await db.from('token_payments').insert(payment)
        if (paymentError) throw paymentError
        await rateLimitReset(db, uploadRateKey)
        return json({
          payment: {
            id: payment.id,
            userId: payment.user_id,
            tokensPurchased: payment.tokens_purchased,
            amountNgn: payment.amount_ngn,
            planName: payment.plan_name,
            senderName: payment.sender_name,
            paymentReference: payment.payment_reference,
            receiptUrl: payment.receipt_url,
            status: payment.status,
            reviewedByAdminId: null,
            reviewedAt: null,
            createdAt: payment.created_at,
          },
        }, 201)
      }

      // /plan-requests
      if (user.role === 'AGENT') {
        return failUpload('Agent and marketer accounts cannot purchase items.', 403)
      }
      if (user.activation_status !== 'APPROVED') {
        return failUpload('Account activation is required to use this feature.', 403, 'ACTIVATION_REQUIRED')
      }
      const catalogItemId = String(form.get('catalogItemId') ?? '')
      const frequency = String(form.get('frequency') ?? '')
      const totalPeriods = Number(form.get('totalPeriods') ?? 0)
      const deliveryName = String(form.get('deliveryName') ?? '').trim()
      const deliveryPhone = String(form.get('deliveryPhone') ?? '').trim()
      const deliveryAddress = String(form.get('deliveryAddress') ?? '').trim()
      const periodRanges: Record<string, [number, number]> = { DAILY: [1, 365], WEEKLY: [1, 52], MONTHLY: [1, 24] }
      const periodRange = periodRanges[frequency]
      if (!/^[0-9a-f-]{36}$/i.test(catalogItemId) || !periodRange || !Number.isInteger(totalPeriods) || totalPeriods < periodRange[0] || totalPeriods > periodRange[1]) {
        return failUpload('Choose an item, a schedule, a valid number of payments, and provide payment details.', 400)
      }
      if (!senderName || senderName.length < 2 || !paymentReference || paymentReference.length < 2) {
        return failUpload('Choose an item, a supported schedule, and provide payment details.', 400)
      }
      if (deliveryName.length < 2 || deliveryName.length > 150 || deliveryPhone.length < 7 || deliveryPhone.length > 30 || deliveryAddress.length < 5 || deliveryAddress.length > 500) {
        return failUpload('Provide a recipient name, valid phone number, and delivery address.', 400)
      }
      const { data: item } = await db.from('catalog_items').select('*').eq('id', catalogItemId).maybeSingle()
      if (!item || !item.in_stock) return failUpload('This item is unavailable.', 404)
      const totalPriceNgn = Math.ceil(item.price_ngn * 1.05)
      if (frequency === 'WEEKLY' && totalPeriods === 52 && totalPriceNgn < 52) {
        return failUpload('The 52-week plan total must be at least ₦52 so every weekly payment is at least ₦1.', 400)
      }
      const { data: duplicateRef } = await db
        .from('plan_requests')
        .select('id')
        .eq('payment_reference', paymentReference)
        .maybeSingle()
      if (duplicateRef) return failUpload('A receipt with this payment reference has already been submitted.', 409)
      const request = {
        id: uuid(),
        user_id: claims.userId,
        catalog_item_id: item.id,
        frequency,
        total_price_ngn: totalPriceNgn,
        total_periods: totalPeriods,
        amount_per_period_ngn: Math.ceil(totalPriceNgn / totalPeriods),
        sender_name: senderName,
        payment_reference: paymentReference,
        delivery_name: deliveryName,
        delivery_phone: deliveryPhone,
        delivery_address: deliveryAddress,
        receipt_url: receiptUrl,
        status: 'PENDING',
        reviewed_by_admin_id: null,
        reviewed_at: null,
        created_at: nowIso(),
      }
      const { error: requestError } = await db.from('plan_requests').insert(request)
      if (requestError) throw requestError
      await rateLimitReset(db, uploadRateKey)
      const mapped = {
        ...mapPlanRequest(request),
        item: mapCatalogItem(item),
      }
      return json({ request: mapped }, 201)
    }

    // ---------- token plans / listings ----------
    if (path === '/tokens/plans' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      return json({ plans: tokenPlans })
    }
    if (path === '/tokens/transactions' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('token_transactions')
        .select('*')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        transactions: (data ?? []).map((row: Record<string, unknown>) => ({
          id: row.id,
          userId: row.user_id,
          tokensPurchased: row.tokens_purchased,
          amountNgn: row.amount_ngn,
          planName: row.plan_name,
          createdAt: row.created_at,
        })),
      })
    }
    if (path === '/tokens/purchases' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('token_payments')
        .select('*')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({ payments: (data ?? []).map(mapPayment) })
    }

    if (path === '/activations/mine' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('activation_payments')
        .select('*')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({ payments: (data ?? []).map(mapPayment) })
    }
    if (path === '/monthly-payments/mine' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('monthly_payments')
        .select('*')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({ payments: (data ?? []).map(mapPayment) })
    }
    if (path === '/plan-requests/mine' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('plan_requests')
        .select('*, catalog_items(*)')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        requests: (data ?? []).map((row: Record<string, unknown>) => ({
          request: mapPlanRequest(row),
          item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
        })),
      })
    }
    if (path === '/installments' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      let planQuery = db
        .from('installment_plans')
        .select('*, catalog_items(*)')
        .order('created_at', { ascending: false })
      if (claims.role !== 'ADMIN') planQuery = planQuery.eq('user_id', claims.userId)
      const { data: plans, error: plansError } = await planQuery
      if (plansError) throw plansError
      const ids = (plans ?? []).map((plan: Record<string, unknown>) => plan.id as string)
      const remittances = ids.length
        ? (await db.from('installment_remittances').select('*').in('installment_plan_id', ids).order('created_at', { ascending: false })).data ?? []
        : []
      return json({
        plans: (plans ?? []).map((row: Record<string, unknown>) => ({
          id: row.id,
          userId: row.user_id,
          catalogItemId: row.catalog_item_id,
          frequency: row.frequency,
          totalPriceNgn: row.total_price_ngn,
          totalPeriods: row.total_periods,
          amountPerPeriodNgn: Number(row.amount_per_period_ngn),
          periodsPaid: row.periods_paid,
          amountRemittedNgn: row.amount_remitted_ngn,
          status: row.status,
          createdAt: row.created_at,
          item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
          remittances: remittances
            .filter((remittance: Record<string, unknown>) => remittance.installment_plan_id === row.id)
            .map(mapRemittance),
        })),
      })
    }
    if (path === '/item-claims' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('item_claims')
        .select('*')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({ claims: (data ?? []).map(mapItemClaim) })
    }

    // Claim the item of a COMPLETED installment plan. One claim per plan (unique index),
    // so resubmitting after a rejection is impossible and double-taps are harmless.
    if (path === '/item-claims' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const parsedClaim = planClaimSchema.safeParse(await readJson(req))
      if (!parsedClaim.success) {
        return fail('This installment plan could not be found.', 404)
      }
      const planId = parsedClaim.data.planId
      const { data: plan } = await db
        .from('installment_plans')
        .select('id, user_id, catalog_item_id, status')
        .eq('id', planId)
        .maybeSingle()
      if (!plan || plan.user_id !== claims.userId) return fail('This installment plan could not be found.', 404)
      if (plan.status !== 'COMPLETED') return fail('You can claim this item once every installment is paid.', 409)
      const { data: existing } = await db
        .from('item_claims')
        .select('id')
        .eq('plan_id', plan.id)
        .maybeSingle()
      if (existing) return fail('A claim for this item is already on file.', 409)
      const row = {
        id: uuid(),
        plan_id: plan.id,
        user_id: claims.userId,
        catalog_item_id: plan.catalog_item_id,
        status: 'CLAIM_REQUESTED',
        requested_at: nowIso(),
        created_at: nowIso(),
      }
      const { error: insertError } = await db.from('item_claims').insert(row)
      if (insertError) throw insertError
      return json({ claim: mapItemClaim(row) }, 201)
    }

    if (path === '/withdrawals/mine' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const { data, error } = await db
        .from('withdrawal_requests')
        .select('*, catalog_items(*)')
        .eq('user_id', claims.userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        requests: (data ?? []).map((row: Record<string, unknown>) => ({
          id: row.id,
          userId: row.user_id,
          type: row.type,
          catalogItemId: row.catalog_item_id,
          item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
          amountNgn: row.amount_ngn,
          status: row.status,
          reviewedByAdminId: row.reviewed_by_admin_id,
          reviewedAt: row.reviewed_at,
          createdAt: row.created_at,
        })),
      })
    }

    if (path === '/withdrawals' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const { data: user } = await db
        .from('users')
        .select('activation_status, monthly_charge_due_at, special_account_unlocked')
        .eq('id', claims.userId)
        .maybeSingle()
      if (!user) return fail('Authentication required.', 401)
      if (claims.role !== 'ADMIN') {
        if (user.activation_status !== 'APPROVED') {
          return fail('Account activation is required to use this feature.', 403, 'ACTIVATION_REQUIRED')
        }
        if (user.monthly_charge_due_at && user.monthly_charge_due_at <= nowIso()) {
          return fail('Your ₦2,000 monthly service charge is due. Submit payment for Admin approval to restore access.', 403, 'MONTHLY_PAYMENT_REQUIRED')
        }
      }
      const parsedWithdrawal = withdrawalSchema.safeParse(await readJson(req))
      if (!parsedWithdrawal.success) {
        return fail('Choose a withdrawal type and enter a valid amount.', 400)
      }
      const body = parsedWithdrawal.data
      if (body.type === 'CASH' && claims.role !== 'AGENT') {
        return fail('Cash withdrawals from commission are only available to agent and marketer accounts.', 403)
      }
      if (body.type === 'CASH') {
        const { data: cashUser, error: cashError } = await db
          .from('users')
          .select('role, commission_balance_ngn')
          .eq('id', claims.userId)
          .maybeSingle()
        if (cashError) throw cashError
        if (!cashUser) return fail('Authentication required.', 401)
        const pendingRows = await db
          .from('withdrawal_requests')
          .select('amount_ngn')
          .eq('user_id', claims.userId)
          .eq('status', 'PENDING')
        const pendingTotal = (pendingRows.data ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
        const available = Math.max(0, Number(cashUser.commission_balance_ngn ?? 0) - pendingTotal)
        if (Number(body.amountNgn) > available) {
          return fail('Insufficient balance. You can claim up to ₦' + available.toLocaleString('en-NG') + '.', 400)
        }
      }
      if (body.type === 'SPECIAL_ACCOUNT') {
        if (!user.special_account_unlocked) {
          return fail('Unlock the Special Account with a valid access code before requesting a withdrawal.', 403)
        }
        const { data: allTx, error: txError } = await db
          .from('special_account_transactions')
          .select('amount_ngn')
        if (txError) throw txError
        const sharedBalance = (allTx ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
        const pendingRows = await db
          .from('withdrawal_requests')
          .select('amount_ngn')
          .eq('type', 'SPECIAL_ACCOUNT')
          .eq('status', 'PENDING')
        const pendingTotal = (pendingRows.data ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
        const available = Math.max(0, sharedBalance - pendingTotal)
        if (Number(body.amountNgn) > available) {
          return fail('Insufficient balance. You can claim up to ₦' + available.toLocaleString('en-NG') + '.', 400)
        }
      }
      let catalogItem: Record<string, unknown> | null = null
      if (body.type === 'ITEM') {
        if (typeof body.catalogItemId !== 'string' || !/^[\da-f-]{36}$/.test(body.catalogItemId)) {
          return fail('Choose an available item for an item withdrawal.', 400)
        }
        const { data: selectedItem } = await db
          .from('catalog_items')
          .select('*')
          .eq('id', body.catalogItemId)
          .eq('in_stock', true)
          .maybeSingle()
        if (!selectedItem) return fail('That item is no longer available. Choose another item.', 409)
        catalogItem = selectedItem
      }
      // Prices always come from the database, never from the request body.
      const requestAmountNgn = body.type === 'ITEM' && catalogItem
        ? Number(catalogItem.price_ngn)
        : body.amountNgn
      const request = {
        id: uuid(),
        user_id: claims.userId,
        type: body.type,
        catalog_item_id: body.type === 'ITEM' ? body.catalogItemId : null,
        amount_ngn: requestAmountNgn,
        status: 'PENDING',
        reviewed_by_admin_id: null,
        reviewed_at: null,
        created_at: nowIso(),
      }
      const { error: insertError } = await db.from('withdrawal_requests').insert(request)
      if (insertError) throw insertError
      return json({
        request: {
          id: request.id,
          userId: request.user_id,
          type: request.type,
          catalogItemId: request.catalog_item_id,
          item: catalogItem ? mapCatalogItem(catalogItem) : null,
          amountNgn: request.amount_ngn,
          status: request.status,
          reviewedByAdminId: null,
          reviewedAt: null,
          createdAt: request.created_at,
        },
      }, 201)
    }

    if (/^\/installments\/[\da-f-]{36}\/remittances$/.test(path) && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const remitRateKey = rateLimitKey('upload', req, undefined, claims.userId)
      const remitLimit = await rateLimitCheck(db, remitRateKey)
      if (remitLimit.blocked) return rateLimited(remitLimit)
      const failRemit = async (message: string, status: number, code?: string): Promise<Response> => {
        await rateLimitFailure(db, remitRateKey)
        return fail(message, status, code)
      }
      if (claims.role !== 'ADMIN') {
        const { data: user } = await db
          .from('users')
          .select('activation_status, monthly_charge_due_at')
          .eq('id', claims.userId)
          .maybeSingle()
        if (!user) return fail('Authentication required.', 401)
        if (user.activation_status !== 'APPROVED') {
          return failRemit('Account activation is required to use this feature.', 403, 'ACTIVATION_REQUIRED')
        }
        if (user.monthly_charge_due_at && user.monthly_charge_due_at <= nowIso()) {
          return failRemit('Your ₦2,000 monthly service charge is due. Submit payment for Admin approval to restore access.', 403, 'MONTHLY_PAYMENT_REQUIRED')
        }
      }
      const planId = path.split('/')[2]
      const form = await readFormData(req)
      assertFormFields(form, ['receipt', 'amountNgn', 'tokenRequested'])
      const file = form.get('receipt')
      const amountNgn = Number(form.get('amountNgn') ?? 0)
      const tokenRequested = String(form.get('tokenRequested') ?? '') === 'true'
      if (!(file instanceof File) || file.size === 0 || !Number.isInteger(amountNgn) || amountNgn <= 0) {
        return failRemit('Enter a valid remittance amount and attach a receipt image.', 400)
      }
      if (file.size > MAX_RECEIPT_BYTES) return failRemit('Uploaded images must be 5 MB or smaller.', 400)
      const remitBytes = new Uint8Array(await file.arrayBuffer())
      const remitType = detectFileType(remitBytes)
      const allowedReceiptMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      if (!remitType || !allowedReceiptMimes.includes(remitType.mime) || file.type !== remitType.mime) {
        return failRemit('Receipt must be a JPEG, PNG, WebP image, or PDF.', 400)
      }
      const { data: plan } = await db.from('installment_plans').select('*').eq('id', planId).maybeSingle()
      if (!plan || (claims.role !== 'ADMIN' && plan.user_id !== claims.userId)) {
        return failRemit('Installment plan not found.', 404)
      }
      if (plan.status !== 'ACTIVE') return failRemit('This installment plan is already complete.', 409)
      const { data: pendingRow } = await db
        .from('installment_remittances')
        .select('amount_ngn')
        .eq('installment_plan_id', plan.id)
        .eq('status', 'PENDING')
      const pendingTotal = (pendingRow ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
      const remaining = plan.total_price_ngn - plan.amount_remitted_ngn - pendingTotal
      const unit = Number(plan.amount_per_period_ngn)
      if (remaining <= 0 || amountNgn <= 0 || amountNgn > remaining) {
        return failRemit(`The next remittance amount is ₦${Math.max(0, remaining).toLocaleString('en-NG')}.`, 400)
      }
      if (isFiftyTwoWeekPlan(plan.frequency, plan.total_periods)) {
        const pendingPeriods = pendingTotal > 0
          ? countFiftyTwoWeekPayments(plan.total_price_ngn, plan.periods_paid, pendingTotal)
          : 0
        if (pendingPeriods === null) {
          return failRemit('Pending payments do not match this plan’s weekly schedule.', 409)
        }
        const nextPaymentIndex = plan.periods_paid + pendingPeriods
        if (countFiftyTwoWeekPayments(plan.total_price_ngn, nextPaymentIndex, amountNgn) === null) {
          const nextAmount = fiftyTwoWeekPaymentAmount(plan.total_price_ngn, nextPaymentIndex)
          return failRemit(`Submit the next scheduled payment of ₦${nextAmount.toLocaleString('en-NG')}.`, 400)
        }
      } else {
        // Pay-ahead: accept 1..N consecutive installment units (capped at the remaining balance).
        const maxUnits = Math.min(Math.floor(remaining / unit), plan.total_periods - plan.periods_paid)
        if (!(amountNgn % unit === 0) || amountNgn / unit > maxUnits) {
          return failRemit(`Pay in whole installment units of ₦${unit.toLocaleString('en-NG')} (1–${maxUnits} payments, ₦${(maxUnits * unit).toLocaleString('en-NG')} max).`, 400)
        }
      }
      const uploaded = await uploadToCloudinary(remitBytes, remitType, claims.userId, 'receipt')
      try {
        await recordMediaAsset(db, {
          publicId: uploaded.publicId,
          provider: 'cloudinary',
          resourceType: uploaded.resourceType,
          format: uploaded.format,
          bytes: uploaded.bytes,
          ownerId: claims.userId,
          kind: 'receipt',
          storedPath: null,
          url: uploaded.url,
          originalName: sanitizeDisplayName(file.name),
        })
      } catch (assetError) {
        try { await deleteCloudinaryAsset(uploaded.publicId) } catch { /* best effort */ }
        throw assetError
      }
      const remittance = {
        id: uuid(),
        installment_plan_id: plan.id,
        amount_ngn: amountNgn,
        receipt_url: uploaded.url,
        status: 'PENDING',
        token_requested: tokenRequested,
        created_at: nowIso(),
      }
      const { error: remittanceError } = await db.from('installment_remittances').insert(remittance)
      if (remittanceError) throw remittanceError
      await rateLimitReset(db, remitRateKey)
      return json({ remittance: mapRemittance(remittance) }, 201)
    }

    // ---------- admin routes ----------
    const isAdmin = claims?.role === 'ADMIN'

    if (path === '/admin/overview' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const count = async (table: string, column?: string, value?: string) => {
        let query = db.from(table).select('*', { count: 'exact', head: true })
        if (column && value) query = query.eq(column, value)
        const { count: total, error } = await query
        if (error) throw error
        return total ?? 0
      }
      const [totalUsers, pendingUsers, approvedUsers, pendingPayments, pendingTokenPayments, activePlans, pendingRemittances] = await Promise.all([
        count('users'),
        count('users', 'activation_status', 'PENDING_APPROVAL'),
        count('users', 'activation_status', 'APPROVED'),
        count('activation_payments', 'status', 'PENDING'),
        count('token_payments', 'status', 'PENDING'),
        count('installment_plans', 'status', 'ACTIVE'),
        count('installment_remittances', 'status', 'PENDING'),
      ])
      return json({
        totalUsers,
        pendingUsers,
        approvedUsers,
        pendingPayments,
        pendingTokenPayments,
        activePlans,
        pendingRemittances,
      })
    }

    if (path === '/admin/activations' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const status = ['APPROVED', 'REJECTED'].includes(url.searchParams.get('status') ?? '') ? url.searchParams.get('status')! : 'PENDING'
      const { data, error } = await db
        .from('activation_payments')
        .select('*, users!activation_payments_user_id_fkey(full_name, email)')
        .eq('status', status)
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        payments: (data ?? []).map((row: Record<string, unknown>) => ({
          payment: mapPayment(row),
          fullName: (row.users as Record<string, unknown>).full_name,
          email: (row.users as Record<string, unknown>).email,
        })),
      })
    }

    if (/^\/admin\/activations\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDecision = decisionSchema.safeParse(await readJson(req))
      if (!parsedDecision.success) return fail('Choose approve or reject.', 400)
      const body = { decision: parsedDecision.data.decision as 'APPROVED' | 'REJECTED' }
      const id = path.split('/').pop()!
      const firstMonthlyDueAt = new Date()
      firstMonthlyDueAt.setMonth(firstMonthlyDueAt.getMonth() + 1)
      // Idempotent claim: only the admin whose update flips PENDING earns the decision,
      // so double-submitting or racing this route cannot double-apply the outcome.
      const { data: claimedPayment, error: updateError } = await db
        .from('activation_payments')
        .update({ status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() })
        .eq('id', id)
        .eq('status', 'PENDING')
        .select()
        .maybeSingle()
      if (updateError) throw updateError
      if (!claimedPayment) return fail('Pending activation receipt not found.', 404)
      const payment = claimedPayment
      const { error: userError } = await db
        .from('users')
        .update({
          activation_status: body.decision === 'APPROVED' ? 'APPROVED' : 'UNPAID',
          ...(body.decision === 'APPROVED' ? { monthly_charge_due_at: firstMonthlyDueAt.toISOString() } : {}),
        })
        .eq('id', payment.user_id)
      if (userError) throw userError
      if (body.decision === 'APPROVED') {
        void sendWelcomeEmail(db, payment.user_id)
      }
      return json({ id: payment.id, status: body.decision })
    }

    if (path === '/admin/monthly-payments' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('monthly_payments')
        .select('*, users!monthly_payments_user_id_fkey(full_name, email, customer_profiles(*))')
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        payments: (data ?? []).map((row: Record<string, unknown>) => {
          const user = row.users as Record<string, unknown>
          const profileList = user.customer_profiles as Record<string, unknown>[] | null
          return {
            payment: mapPayment(row),
            fullName: user.full_name,
            email: user.email,
            customerProfile: mapProfile(profileList?.[0] ?? null),
          }
        }),
      })
    }

    if (/^\/admin\/monthly-payments\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDecision = decisionSchema.safeParse(await readJson(req))
      if (!parsedDecision.success) return fail('Choose approve or reject for this monthly payment.', 400)
      const body = { decision: parsedDecision.data.decision as 'APPROVED' | 'REJECTED' }
      const id = path.split('/').pop()!
      let nextDueAt: string | null = null
      if (body.decision === 'APPROVED') {
        const { data: dueUser } = await db
          .from('users')
          .select('monthly_charge_due_at')
          .eq('id', (await db.from('monthly_payments').select('user_id').eq('id', id).maybeSingle()).data?.user_id ?? '')
          .maybeSingle()
        const base = dueUser?.monthly_charge_due_at ? new Date(dueUser.monthly_charge_due_at) : new Date()
        if (base < new Date()) nextDueAt = new Date().toISOString()
        else nextDueAt = base.toISOString()
        const date = new Date(nextDueAt)
        date.setMonth(date.getMonth() + 1)
        nextDueAt = date.toISOString()
      }
      // Idempotent claim: the status flip to a decided value happens exactly once.
      const { data: payment, error: updateError } = await db
        .from('monthly_payments')
        .update({ status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() })
        .eq('id', id)
        .eq('status', 'PENDING')
        .select()
        .maybeSingle()
      if (updateError) throw updateError
      if (!payment) return fail('Pending monthly payment not found.', 404)
      if (nextDueAt) {
        const { error: userUpdateError } = await db
          .from('users')
          .update({ monthly_charge_due_at: nextDueAt })
          .eq('id', payment.user_id)
        if (userUpdateError) throw userUpdateError
      }
      return json({ id: payment.id, status: body.decision, monthlyChargeDueAt: nextDueAt })
    }

    if (path === '/admin/withdrawals' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('withdrawal_requests')
        .select('*, catalog_items(*), users!withdrawal_requests_user_id_fkey(full_name, email, role, commission_balance_ngn)')
        .order('created_at', { ascending: false })
      if (error) throw error
      const { data: profiles, error: profilesError } = await db.from('customer_profiles').select('*')
      if (profilesError) throw profilesError
      return json({
        requests: (data ?? []).map((row: Record<string, unknown>) => {
          const user = row.users as Record<string, unknown>
          const profile = (profiles ?? []).find((candidate: Record<string, unknown>) => candidate.user_id === row.user_id) ?? null
          return {
            request: {
              id: row.id,
              userId: row.user_id,
              type: row.type,
              catalogItemId: row.catalog_item_id,
              item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
              amountNgn: row.amount_ngn,
              status: row.status,
              reviewedByAdminId: row.reviewed_by_admin_id,
              reviewedAt: row.reviewed_at,
              createdAt: row.created_at,
            },
            fullName: user.full_name,
            email: user.email,
            role: user.role,
            commissionBalanceNgn: Number(user.commission_balance_ngn ?? 0),
            customerProfile: mapProfile(profile),
          }
        }),
      })
    }

    if (/^\/admin\/withdrawals\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDecision = releaseDecisionSchema.safeParse(await readJson(req))
      if (!parsedDecision.success) return fail('Choose release or reject for this withdrawal request.', 400)
      const body = { decision: parsedDecision.data.decision as 'RELEASED' | 'REJECTED' }
      const id = path.split('/').pop()!
      // Idempotent claim: flip PENDING to the decision first; only the admin whose
      // update matches wins, so a double-submit can never release money twice.
      const { data: request, error: claimError } = await db
        .from('withdrawal_requests')
        .update({ status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() })
        .eq('id', id)
        .eq('status', 'PENDING')
        .select()
        .maybeSingle()
      if (claimError) throw claimError
      if (!request) return fail('Pending withdrawal request not found.', 404)
      const { data: user } = await db
        .from('users')
        .select('role, email, full_name, special_account_unlocked')
        .eq('id', request.user_id)
        .maybeSingle()
      if (body.decision === 'RELEASED' && request.type === 'SPECIAL_ACCOUNT') {
        const { error: txError } = await db.from('special_account_transactions').insert({
          id: uuid(),
          user_id: request.user_id,
          installment_remittance_id: null,
          type: 'WITHDRAWAL',
          amount_ngn: -Number(request.amount_ngn),
          created_at: nowIso(),
        })
        if (txError) throw txError
      }
      if (body.decision === 'RELEASED' && user?.role === 'AGENT' && request.type === 'CASH') {
        // Atomic guarded deduction: the WHERE clause refuses to overdraw the balance.
        const { data: deducted, error: balanceError } = await db
          .rpc('deduct_commission_balance', { p_user_id: request.user_id, p_amount: Number(request.amount_ngn) })
        if (balanceError) throw balanceError
        if (deducted === false) {
          return fail('The commission balance no longer covers this payout. Reject it or release a smaller amount.', 409)
        }
      }
      try {
        const released = body.decision === 'RELEASED'
        const amount = `₦${Number(request.amount_ngn).toLocaleString('en-NG')}`
        await db.from('notifications').insert({
          id: uuid(),
          user_id: request.user_id,
          title: released ? 'Commission payout approved' : 'Commission payout rejected',
          body: released
            ? `Your commission payout request of ${amount} has been approved. Your payment is on the way.`
            : `Your commission payout request of ${amount} was rejected. Your commission balance was not deducted.`,
          created_by_admin_id: claims.userId,
          created_at: nowIso(),
        })
        await sendPayoutDecisionEmail(db, request.user_id, body.decision, Number(request.amount_ngn))
      } catch (notifyIssue) {
        console.error('Payout decision notification error:', notifyIssue)
      }
      return json({ id: request.id, status: body.decision })
    }

    if (path === '/admin/item-claims' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('item_claims')
        .select('*, installment_plans(catalog_items(*), users(full_name, email))')
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        claims: (data ?? []).map((row: Record<string, unknown>) => {
          const plan = row.installment_plans as Record<string, unknown> | null
          const planUser = plan?.users as Record<string, unknown> | null
          return {
            claim: mapItemClaim(row),
            fullName: planUser?.full_name ?? null,
            email: planUser?.email ?? null,
            item: plan?.catalog_items ? mapCatalogItem(plan.catalog_items as Record<string, unknown>) : null,
          }
        }),
      })
    }

    if (/^\/admin\/item-claims\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedClaimStatus = claimStatusSchema.safeParse(await readJson(req))
      if (!parsedClaimStatus.success) return fail('Choose mark collected or reject for this claim.', 400)
      const body = { status: parsedClaimStatus.data.status as 'CLAIMED' | 'REJECTED' }
      const id = path.split('/').pop()!
      const { data: claim, error: claimError } = await db
        .from('item_claims')
        .update({ status: body.status, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() })
        .eq('id', id)
        .eq('status', 'CLAIM_REQUESTED')
        .select()
        .maybeSingle()
      if (claimError) throw claimError
      if (!claim) return fail('This claim has already been decided or does not exist.', 404)
      return json({ claim: mapItemClaim(claim) })
    }

    // Commission payout: an agent requests their own available balance as cash.
    if (path === '/agent/commission-payout' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      if (claims.role !== 'AGENT' && claims.role !== 'ADMIN') return fail('Only marketers can request a commission payout.', 403)
      const parsedPayout = payoutSchema.safeParse(await readJson(req))
      if (!parsedPayout.success) {
        return fail('Enter a valid payout amount.', 400)
      }
      const amountNgn = parsedPayout.data.amountNgn
      const { data: agent } = await db
        .from('users')
        .select('commission_balance_ngn, activation_status, monthly_charge_due_at')
        .eq('id', claims.userId)
        .maybeSingle()
      if (!agent) return fail('Authentication required.', 401)
      if (agent.activation_status !== 'APPROVED') {
        return fail('Account activation is required to use this feature.', 403, 'ACTIVATION_REQUIRED')
      }
      if (agent.monthly_charge_due_at && agent.monthly_charge_due_at <= nowIso()) {
        return fail('Your ₦2,000 monthly service charge is due. Submit payment for Admin approval to restore access.', 403, 'MONTHLY_PAYMENT_REQUIRED')
      }
      const available = Number(agent.commission_balance_ngn ?? 0)
      const pendingRows = await db
        .from('withdrawal_requests')
        .select('amount_ngn')
        .eq('user_id', claims.userId)
        .eq('status', 'PENDING')
      const pendingTotal = (pendingRows.data ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
      if (amountNgn > available - pendingTotal) {
        return fail(`You can request up to ₦${Math.max(0, available - pendingTotal).toLocaleString('en-NG')} of commission.`, 400)
      }
      const request = {
        id: uuid(),
        user_id: claims.userId,
        type: 'CASH',
        catalog_item_id: null,
        amount_ngn: amountNgn,
        status: 'PENDING',
        reviewed_by_admin_id: null,
        reviewed_at: null,
        created_at: nowIso(),
      }
      const { error: insertError } = await db.from('withdrawal_requests').insert(request)
      if (insertError) throw insertError
      return json({ request: {
        id: request.id,
        userId: request.user_id,
        type: 'CASH',
        catalogItemId: null,
        item: null,
        amountNgn: request.amount_ngn,
        status: 'PENDING',
        reviewedByAdminId: null,
        reviewedAt: null,
        createdAt: request.created_at,
      } }, 201)
    }

    if (path === '/admin/token-purchases' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('token_payments')
        .select('*, users!token_payments_user_id_fkey(full_name, email)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        payments: (data ?? []).map((row: Record<string, unknown>) => ({
          payment: mapPayment(row),
          fullName: (row.users as Record<string, unknown>).full_name,
          email: (row.users as Record<string, unknown>).email,
        })),
      })
    }

    if (/^\/admin\/token-purchases\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDecision = decisionSchema.safeParse(await readJson(req))
      if (!parsedDecision.success) return fail('Choose approve or reject for this token payment.', 400)
      const body = { decision: parsedDecision.data.decision as 'APPROVED' | 'REJECTED' }
      const id = path.split('/').pop()!
      // Idempotent claim: only the admin whose update flips PENDING credits the tokens.
      const { data: payment, error: claimError } = await db
        .from('token_payments')
        .update({ status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() })
        .eq('id', id)
        .eq('status', 'PENDING')
        .select()
        .maybeSingle()
      if (claimError) throw claimError
      if (!payment) return fail('Pending token payment not found.', 404)
      if (body.decision === 'APPROVED') {
        const { error: txError } = await db.from('token_transactions').insert({
          id: uuid(),
          user_id: payment.user_id,
          tokens_purchased: payment.tokens_purchased,
          amount_ngn: payment.amount_ngn,
          plan_name: payment.plan_name,
          created_at: nowIso(),
        })
        if (txError) throw txError
        const { error: balanceError } = await db
          .rpc('credit_token_balance', { p_user_id: payment.user_id, p_tokens: payment.tokens_purchased })
        if (balanceError) throw balanceError
      }
      const { data: refreshed } = await db.from('users').select('*').eq('id', payment.user_id).maybeSingle()
      return json({
        payment: {
          ...mapPayment({ ...payment, status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: nowIso() }),
        },
        user: refreshed ? mapUser(refreshed) : null,
      })
    }

    if (path === '/admin/plan-requests' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('plan_requests')
        .select('*, catalog_items(*), users!plan_requests_user_id_fkey(full_name, email, customer_profiles(agent_marketer_code))')
        .order('created_at', { ascending: false })
      if (error) throw error
      return json({
        requests: (data ?? []).map((row: Record<string, unknown>) => {
          const user = row.users as Record<string, unknown>
          const profileList = user.customer_profiles as Record<string, unknown>[] | null
          return {
            request: mapPlanRequest(row),
            item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
            fullName: user.full_name,
            email: user.email,
            agentMarketerCode: profileList?.[0]?.agent_marketer_code ?? null,
          }
        }),
      })
    }

    if (/^\/admin\/plan-requests\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDecision = decisionSchema.safeParse(await readJson(req))
      if (!parsedDecision.success) return fail('Choose approve or reject for this plan request.', 400)
      const body = { decision: parsedDecision.data.decision as 'APPROVED' | 'REJECTED' }
      const id = path.split('/').pop()!
      const { data: request } = await db.from('plan_requests').select('*').eq('id', id).maybeSingle()
      if (!request || request.status !== 'PENDING') return fail('Pending plan request not found.', 404)
      const { data: item } = await db.from('catalog_items').select('*').eq('id', request.catalog_item_id).maybeSingle()
      if (body.decision === 'APPROVED' && (!item || !item.in_stock)) {
        return fail('This requested item is no longer available.', 409)
      }
      const { data: profile } = await db
        .from('customer_profiles')
        .select('agent_marketer_code')
        .eq('user_id', request.user_id)
        .maybeSingle()
      let agent: { id: string } | null = null
      if (profile?.agent_marketer_code && profile.agent_marketer_code !== '0000') {
        const { data } = await db
          .from('users')
          .select('id')
          .eq('agent_code', profile.agent_marketer_code)
          .eq('role', 'AGENT')
          .maybeSingle()
        agent = data
      }
      const reviewedAt = nowIso()
      const planId = uuid()
      const firstRemittanceId = uuid()
      const principalPaidNgn = item
        ? principalAmountPaid(request.amount_per_period_ngn, item.price_ngn, request.total_price_ngn)
        : 0
      const commissionNgn = agent && item ? calculateAgentPlanCommission(principalPaidNgn) : 0
      const { data: claimedRequest, error: updateError } = await db
        .from('plan_requests')
        .update({ status: body.decision, reviewed_by_admin_id: claims.userId, reviewed_at: reviewedAt })
        .eq('id', request.id)
        .eq('status', 'PENDING')
        .select()
        .maybeSingle()
      if (updateError) throw updateError
      if (!claimedRequest) return fail('Pending plan request not found.', 404)
      if (body.decision === 'APPROVED' && item) {
        const { error: planError } = await db.from('installment_plans').insert({
          id: planId,
          user_id: request.user_id,
          catalog_item_id: request.catalog_item_id,
          frequency: request.frequency,
          total_price_ngn: request.total_price_ngn,
          total_periods: request.total_periods,
          amount_per_period_ngn: request.amount_per_period_ngn,
          periods_paid: 1,
          amount_remitted_ngn: request.amount_per_period_ngn,
          status: request.total_periods === 1 ? 'COMPLETED' : 'ACTIVE',
          created_at: reviewedAt,
        })
        if (planError) throw planError
        const { error: remittanceError } = await db.from('installment_remittances').insert({
          id: firstRemittanceId,
          installment_plan_id: planId,
          amount_ngn: request.amount_per_period_ngn,
          receipt_url: request.receipt_url,
          status: 'CONFIRMED',
          created_at: reviewedAt,
        })
        if (remittanceError) throw remittanceError
        const { error: specialCreditError } = await db.rpc('credit_special_account_remittance', {
          p_remittance_id: firstRemittanceId,
        })
        if (specialCreditError) throw specialCreditError
        if (agent && item && commissionNgn > 0) {
          const { data: agentUser } = await db
            .from('users')
            .select('commission_balance_ngn')
            .eq('id', agent.id)
            .maybeSingle()
          const { error: commissionError } = await db.from('agent_commissions').insert({
            id: uuid(),
            agent_id: agent.id,
            user_id: request.user_id,
            installment_remittance_id: firstRemittanceId,
            amount_ngn: commissionNgn,
            created_at: reviewedAt,
          })
          if (commissionError) throw commissionError
          const { error: balanceError } = await db
            .rpc('credit_commission_balance', { p_user_id: agent.id, p_amount: commissionNgn })
          if (balanceError) throw balanceError
        }
      }
      return json({ id: request.id, status: body.decision, planId: body.decision === 'APPROVED' ? planId : null })
    }

    if (path === '/admin/special-account-pins' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data: pins, error } = await db
        .from('special_account_pins')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      const { data: members } = await db.from('users').select('id, full_name, email')
      const memberById = new Map((members ?? []).map((member: Record<string, unknown>) => [member.id as string, member]))
      return json({
        pins: (pins ?? []).map((pin: Record<string, unknown>) => ({
          id: pin.id,
          pin: pin.pin,
          assignedUserId: pin.assigned_user_id,
          redeemedByUserId: pin.redeemed_by_user_id,
          redeemedAt: pin.redeemed_at,
          revokedAt: pin.revoked_at,
          createdAt: pin.created_at,
          assignedUser: pin.assigned_user_id
            ? memberById.get(pin.assigned_user_id as string) ?? null
            : null,
          redeemedByUser: pin.redeemed_by_user_id
            ? memberById.get(pin.redeemed_by_user_id as string) ?? null
            : null,
        })),
      })
    }

    if (path === '/admin/special-account-pins' && req.method === 'POST') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedPinCreate = pinCreateSchema.safeParse(await readJson(req))
      if (!parsedPinCreate.success) return fail('Select a user account for this PIN.', 400)
      const body = { userId: parsedPinCreate.data.userId }
      const { data: member } = await db
        .from('users')
        .select('id, role')
        .eq('id', body.userId)
        .maybeSingle()
      if (!member || member.role === 'ADMIN') return fail('Select an existing non-admin user account.', 404)
      let createdPin: Record<string, unknown> | undefined
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const pin = generateSpecialAccountPin()
        const { data: existing } = await db
          .from('special_account_pins')
          .select('id')
          .eq('pin', pin)
          .maybeSingle()
        if (existing) continue
        const row = {
          id: uuid(),
          pin,
          assigned_user_id: member.id,
          created_at: nowIso(),
        }
        const { data: inserted, error: pinError } = await db
          .from('special_account_pins')
          .insert(row)
          .select()
          .single()
        if (pinError) throw pinError
        createdPin = inserted
        break
      }
      if (!createdPin) return fail('A unique PIN could not be generated. Please try again.', 503)
      return json({
        pin: {
          id: createdPin.id,
          pin: createdPin.pin,
          assignedUserId: createdPin.assigned_user_id,
          redeemedByUserId: createdPin.redeemed_by_user_id,
          redeemedAt: createdPin.redeemed_at,
          revokedAt: createdPin.revoked_at,
          createdAt: createdPin.created_at,
        },
      }, 201)
    }

    if (/^\/admin\/special-account-pins\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedPinAssign = pinAssignSchema.safeParse(await readJson(req))
      if (!parsedPinAssign.success) return fail('Choose a user to assign the PIN or revoke it.', 400)
      const body = parsedPinAssign.data
      const id = path.split('/').pop()!
      const { data: existingPin } = await db
        .from('special_account_pins')
        .select('*')
        .eq('id', id)
        .maybeSingle()
      if (!existingPin) return fail('Special Account PIN not found.', 404)
      if (existingPin.redeemed_at || existingPin.revoked_at) {
        return fail('Only unused PINs can be assigned or revoked.', 409)
      }
      let assignedUserId: string | null = null
      if (body.action === 'ASSIGN') {
        const { data: member } = await db
          .from('users')
          .select('id, role, special_account_unlocked')
          .eq('id', body.userId ?? '')
          .maybeSingle()
        if (!member || member.role === 'ADMIN') return fail('Select an existing non-admin user account.', 404)
        if (member.special_account_unlocked) return fail('This user has already unlocked their Special Account.', 409)
        assignedUserId = member.id
      }
      const update = body.action === 'REVOKE'
        ? { revoked_at: nowIso() }
        : { assigned_user_id: assignedUserId }
      const { data: updatedPin, error: updateError } = await db
        .from('special_account_pins')
        .update(update)
        .eq('id', existingPin.id)
        .is('redeemed_at', null)
        .is('revoked_at', null)
        .select()
        .single()
      if (updateError || !updatedPin) return fail('This PIN is no longer available to change.', 409)
      return json({
        pin: {
          id: updatedPin.id,
          pin: updatedPin.pin,
          assignedUserId: updatedPin.assigned_user_id,
          redeemedByUserId: updatedPin.redeemed_by_user_id,
          redeemedAt: updatedPin.redeemed_at,
          revokedAt: updatedPin.revoked_at,
          createdAt: updatedPin.created_at,
        },
      })
    }

    if (path === '/admin/special-account/deduct' && req.method === 'POST') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedDeduct = specialDeductSchema.safeParse(await readJson(req))
      if (!parsedDeduct.success) {
        return fail('Choose a member and enter a deduction amount in whole naira.', 400)
      }
      const body = parsedDeduct.data
      const reason = (body.reason ?? '').trim()
      if (reason.length > 200) return fail('Keep the reason under 200 characters.', 400)
      const { data: member } = await db
        .from('users')
        .select('id, role, special_account_unlocked')
        .eq('id', body.userId)
        .maybeSingle()
      if (!member || member.role === 'ADMIN') return fail('Select an existing non-admin member account.', 404)
      if (!member.special_account_unlocked) return fail('This member has not unlocked their Special Account.', 409)
      const { data: allTx, error: txError } = await db
        .from('special_account_transactions')
        .select('amount_ngn')
      if (txError) throw txError
      const balance = (allTx ?? []).reduce((sum: number, row: Record<string, unknown>) => sum + Number(row.amount_ngn), 0)
      if ((body.amountNgn as number) > balance) {
        return fail(`Insufficient balance. The Special Account holds ₦${balance.toLocaleString('en-NG')}.`, 400)
      }
      const { data: deducted, error: insertError } = await db
        .from('special_account_transactions')
        .insert({
          id: uuid(),
          user_id: member.id,
          installment_remittance_id: null,
          type: 'WITHDRAWAL',
          amount_ngn: -(body.amountNgn as number),
          created_at: nowIso(),
        })
        .select('id')
        .maybeSingle()
      if (insertError) throw insertError
      return json({ id: deducted?.id ?? null, amountNgn: body.amountNgn, balanceNgn: balance - (body.amountNgn as number) }, 201)
    }

    if (path === '/admin/users' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const pageSize = 1000
      const rows: Record<string, unknown>[] = []
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await db
          .from('users')
          .select('*, customer_profiles(*)')
          .order('created_at', { ascending: false })
          .order('id')
          .range(offset, offset + pageSize - 1)
        if (error) throw error
        const page = (data ?? []) as Record<string, unknown>[]
        rows.push(...page)
        if (page.length < pageSize) break
      }
      const { data: planOwners } = await db.from('installment_plans').select('user_id')
      const activeOwnerIds = new Set((planOwners ?? []).map((owner: Record<string, unknown>) => owner.user_id as string))
      return json({
        users: rows.map((row, index) => ({
          ...mapUser(row),
          serialNumber: index + 1,
          hasInstallmentPlan: activeOwnerIds.has(row.id as string),
          customerProfile: mapProfile((row.customer_profiles ?? null) as Record<string, unknown> | null),
        })),
      })
    }

    if (/^\/admin\/users\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedUserPatch = adminUserPatchSchema.safeParse(await readJson(req))
      if (!parsedUserPatch.success) {
        return fail('Provide a valid role, activation status, or non-negative token balance.', 400)
      }
      const body = parsedUserPatch.data
      const updates: Record<string, unknown> = {}
      if (body.tokenBalance !== undefined) updates.token_balance = body.tokenBalance
      if (body.role !== undefined) updates.role = body.role
      if (body.activationStatus !== undefined) updates.activation_status = body.activationStatus
      if (Object.keys(updates).length === 0) return fail('Provide a valid role, activation status, or non-negative token balance.', 400)
      const userId = path.split('/').pop()!
      if (userId === claims.userId && updates.role && updates.role !== 'ADMIN') {
        return fail('You cannot remove your own administrator access.', 400)
      }
      const { data: updated, error: updateError } = await db
        .from('users')
        .update(updates)
        .eq('id', userId)
        .select()
        .maybeSingle()
      if (updateError) throw updateError
      if (!updated) return fail('User not found.', 404)
      return json({ user: mapUser(updated) })
    }

    if (/^\/admin\/users\/[\da-f-]{36}$/.test(path) && req.method === 'DELETE') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const userId = path.split('/').pop()!
      if (userId === claims.userId) {
        return fail('You cannot delete your own administrator account.', 409)
      }
      const { data: target, error: targetError } = await db
        .from('users')
        .select('id, role')
        .eq('id', userId)
        .maybeSingle()
      if (targetError) throw targetError
      if (!target) return fail('User not found.', 404)
      if (target.role === 'ADMIN') return fail('Administrator accounts cannot be deleted here.', 409)

      const { error: authDeleteError } = await db.auth.admin.deleteUser(userId)
      if (authDeleteError && authDeleteError.code !== 'user_not_found') throw authDeleteError
      const { error: profileDeleteError } = await db
        .from('customer_profiles')
        .delete()
        .eq('user_id', userId)
      if (profileDeleteError) throw profileDeleteError
      const { data: deletedUser, error: userDeleteError } = await db
        .from('users')
        .delete()
        .eq('id', userId)
        .select('id')
        .maybeSingle()
      if (userDeleteError) throw userDeleteError
      if (!deletedUser) return fail('User not found.', 404)
      return json({ deleted: true, id: userId, authUserDeleted: !authDeleteError })
    }

    if (path === '/admin/installments' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data: plans, error: plansError } = await db
        .from('installment_plans')
        .select('*, catalog_items(*), users!installment_plans_user_id_fkey(full_name, email)')
        .order('created_at', { ascending: false })
      if (plansError) throw plansError
      const { data: remittances, error: remittancesError } = await db
        .from('installment_remittances')
        .select('*, installment_plans!inner(user_id, catalog_items(model), users(full_name))')
        .order('created_at', { ascending: false })
      if (remittancesError) throw remittancesError
      return json({
        plans: (plans ?? []).map((row: Record<string, unknown>) => ({
          plan: {
            id: row.id,
            userId: row.user_id,
            catalogItemId: row.catalog_item_id,
            frequency: row.frequency,
            totalPriceNgn: row.total_price_ngn,
            totalPeriods: row.total_periods,
            amountPerPeriodNgn: Number(row.amount_per_period_ngn),
            periodsPaid: row.periods_paid,
            amountRemittedNgn: row.amount_remitted_ngn,
            status: row.status,
            createdAt: row.created_at,
            item: row.catalog_items ? mapCatalogItem(row.catalog_items as Record<string, unknown>) : null,
          },
          fullName: (row.users as Record<string, unknown>).full_name,
          email: (row.users as Record<string, unknown>).email,
        })),
        remittances: (remittances ?? []).map((row: Record<string, unknown>) => {
          const plan = row.installment_plans as Record<string, unknown>
          return {
            remittance: mapRemittance(row),
            userId: plan.user_id,
            fullName: (plan.users as Record<string, unknown>).full_name,
            model: plan.catalog_items
              ? String((plan.catalog_items as Record<string, unknown>).model ?? '')
              : 'Unknown item',
          }
        }),
      })
    }

    if (/^\/admin\/remittances\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const id = path.split('/').pop()!
      const { data: remittance } = await db
        .from('installment_remittances')
        .select('*')
        .eq('id', id)
        .maybeSingle()
      if (!remittance || remittance.status !== 'PENDING') return fail('Pending remittance not found.', 404)
      const { data: plan } = await db
        .from('installment_plans')
        .select('*')
        .eq('id', remittance.installment_plan_id)
        .maybeSingle()
      if (!plan || plan.status !== 'ACTIVE') return fail('This installment plan is no longer active.', 409)
      const amountRemittedNgn = plan.amount_remitted_ngn + remittance.amount_ngn
      const fiftyTwoWeekPlan = isFiftyTwoWeekPlan(plan.frequency, plan.total_periods)
      const periodsCovered = fiftyTwoWeekPlan
        ? findFiftyTwoWeekPaymentCount(plan.total_price_ngn, plan.periods_paid, remittance.amount_ngn)
        : Math.max(1, Math.round(remittance.amount_ngn / Number(plan.amount_per_period_ngn)))
      if (periodsCovered === null) {
        throw new Error('Confirmed payment does not match the weekly installment schedule.')
      }
      const periodsPaid = fiftyTwoWeekPlan
        ? Math.min(plan.total_periods, plan.periods_paid + periodsCovered)
        : Math.min(plan.total_periods, Math.ceil(amountRemittedNgn / Number(plan.amount_per_period_ngn)))
      const { data: confirmedRemittance, error: confirmError } = await db
        .from('installment_remittances')
        .update({ status: 'CONFIRMED' })
        .eq('id', remittance.id)
        .eq('status', 'PENDING')
        .select('id')
        .maybeSingle()
      if (confirmError) throw confirmError
      if (!confirmedRemittance) return fail('This remittance has already been confirmed.', 409)
      const { error: planError } = await db
        .from('installment_plans')
        .update({
          amount_remitted_ngn: amountRemittedNgn,
          periods_paid: periodsPaid,
          status: amountRemittedNgn >= plan.total_price_ngn ? 'COMPLETED' : 'ACTIVE',
        })
        .eq('id', plan.id)
      if (planError) throw planError
      const { error: specialCreditError } = await db.rpc('credit_special_account_remittance', {
        p_remittance_id: remittance.id,
      })
      if (specialCreditError) throw specialCreditError
      const { data: item, error: itemError } = await db
        .from('catalog_items')
        .select('price_ngn')
        .eq('id', plan.catalog_item_id)
        .maybeSingle()
      if (itemError) throw itemError
      const principalPaidNgn = principalAmountPaid(
        remittance.amount_ngn,
        item?.price_ngn,
        plan.total_price_ngn,
      )
      const { data: profile } = await db
        .from('customer_profiles')
        .select('agent_marketer_code')
        .eq('user_id', plan.user_id)
        .maybeSingle()
      if (profile?.agent_marketer_code && profile.agent_marketer_code !== '0000') {
        const { data: agent } = await db
          .from('users')
          .select('id, role, commission_balance_ngn')
          .eq('agent_code', profile.agent_marketer_code)
          .eq('role', 'AGENT')
          .maybeSingle()
        if (agent) {
          const agentCommissionNgn = calculateAgentPlanCommission(principalPaidNgn)
          if (agentCommissionNgn > 0) {
            const { error: commissionError } = await db.from('agent_commissions').insert({
              id: uuid(),
              agent_id: agent.id,
              user_id: plan.user_id,
              installment_remittance_id: remittance.id,
              amount_ngn: agentCommissionNgn,
              created_at: nowIso(),
            })
            if (commissionError) throw commissionError
            const { error: agentBalanceError } = await db
              .rpc('credit_commission_balance', { p_user_id: agent.id, p_amount: agentCommissionNgn })
            if (agentBalanceError) throw agentBalanceError
          }
        }
      }
      let issuedToken: number | null = null
      if (remittance.token_requested) {
        // One token per installment unit covered by this payment.
        issuedToken = periodsCovered
        const { error: tokenTxError } = await db.from('token_transactions').insert({
          id: uuid(),
          user_id: plan.user_id,
          tokens_purchased: issuedToken,
          amount_ngn: remittance.amount_ngn,
          plan_name: 'Installment Reward',
          created_at: nowIso(),
        })
        if (tokenTxError) throw tokenTxError
        const { error: tokenBalanceError } = await db
          .rpc('credit_token_balance', { p_user_id: plan.user_id, p_tokens: issuedToken })
        if (tokenBalanceError) throw tokenBalanceError
        const { error: issuedError } = await db
          .from('installment_remittances')
          .update({ issued_token: issuedToken })
          .eq('id', remittance.id)
        if (issuedError) throw issuedError
        const { data: planItem } = await db
          .from('catalog_items')
          .select('model')
          .eq('id', plan.catalog_item_id)
          .maybeSingle()
        const { error: notifError } = await db.from('notifications').insert({
          id: uuid(),
          user_id: plan.user_id,
          title: 'Payment confirmed — token issued',
          body: `Your payment of ₦${remittance.amount_ngn.toLocaleString('en-NG')} for ${planItem?.model ?? 'your item'} was confirmed and ${issuedToken} token${issuedToken === 1 ? '' : 's'} ${issuedToken === 1 ? 'was' : 'were'} credited to your wallet.`,
          created_by_admin_id: claims.userId,
          created_at: nowIso(),
        })
        if (notifError) throw notifError
      }
      return json({ id: remittance.id, status: 'CONFIRMED', amountRemittedNgn, periodsPaid, issuedToken })
    }

    if (path === '/admin/settings' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const terms = await getSetting(db, 'TERMS_AND_CONDITIONS')
      const bank = await getSetting(db, 'ACTIVATION_BANK_DETAILS')
      return json({ terms: terms?.content ?? '', bank: bank ? JSON.parse(bank.content) : null })
    }

    if (path === '/admin/settings/christmas-marquee' && req.method === 'PUT') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedMarquee = marqueeSchema.safeParse(await readJson(req))
      if (!parsedMarquee.success) {
        return fail('Provide a banner message and enabled status.', 400)
      }
      const body = parsedMarquee.data
      const content = JSON.stringify({ enabled: body.enabled, message: body.message })
      const { error } = await db
        .from('app_settings')
        .upsert({ key: 'CHRISTMAS_MARQUEE_CONFIG', content, updated_at: nowIso(), updated_by_admin_id: claims.userId }, { onConflict: 'key' })
      if (error) throw error
      return json({ enabled: body.enabled, message: body.message })
    }

    if (path === '/admin/settings/terms' && req.method === 'PUT') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedTerms = termsSchema.safeParse(await readJson(req))
      if (!parsedTerms.success) return fail('Terms and conditions must contain at least 10 characters.', 400)
      const content = parsedTerms.data.content.trim()
      const { error } = await db
        .from('app_settings')
        .upsert({ key: 'TERMS_AND_CONDITIONS', content, updated_at: nowIso(), updated_by_admin_id: claims.userId }, { onConflict: 'key' })
      if (error) throw error
      return json({ content })
    }

    if (path === '/admin/settings/bank' && req.method === 'PUT') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedBank = bankSchema.safeParse(await readJson(req))
      if (!parsedBank.success) {
        return fail('Provide a bank name, account name, and valid 10-digit account number.', 400)
      }
      const bankName = parsedBank.data.bankName
      const accountName = parsedBank.data.accountName
      const accountNumber = parsedBank.data.accountNumber
      const content = JSON.stringify({ bankName, accountName, accountNumber })
      const { error } = await db
        .from('app_settings')
        .upsert({ key: 'ACTIVATION_BANK_DETAILS', content, updated_at: nowIso(), updated_by_admin_id: claims.userId }, { onConflict: 'key' })
      if (error) throw error
      return json({ bankName, accountName, accountNumber })
    }

    // ---------- catalog admin ----------
    if (path === '/admin/catalog' && req.method === 'POST') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const form = await readFormData(req, MAX_IMAGE_BYTES + 64 * 1024)
      assertFormFields(form, ['category', 'brand', 'model', 'inchesOrSize', 'color', 'description', 'sizeOptions', 'imageUrl', 'condition', 'priceNgn', 'specs', 'inStock', 'image'])
      const getValue = (key: string) => String(form.get(key) ?? '').trim()
      const category = getValue('category')
      const brand = normalizeBrand(getValue('brand'))
      const model = getValue('model')
      const inchesOrSize = getValue('inchesOrSize')
      const color = getValue('color')
      const description = getValue('description')
      const sizeOptions = getValue('sizeOptions')
      const submittedImageUrl = getValue('imageUrl')
      const condition = getValue('condition') || 'NEW'
      const priceNgn = parseCatalogPriceNgn(form.get('priceNgn'))
      const specs = getValue('specs')
      const inStock = form.get('inStock') === null ? true : String(form.get('inStock')) === 'true'
      const textValues: Record<CatalogTextField, string> = {
        category, brand, model, inchesOrSize, condition, specs, color, description, sizeOptions,
      }
      for (const field of Object.keys(textValues) as CatalogTextField[]) {
        const fieldError = catalogTextFieldError(field, textValues[field])
        if (fieldError) return fail(fieldError, 400, 'INVALID_CATALOG_FIELD')
      }
      if (priceNgn === null) {
        return fail('Price must be a whole number between 1 and 1,000,000,000 naira.', 400, 'INVALID_CATALOG_PRICE')
      }
      let imageUrl: string | null = submittedImageUrl || null
      if (imageUrl && !(await isAllowedCatalogImageUrl(db, imageUrl))) {
        return fail('Provide a valid product image URL.', 400, 'INVALID_MEDIA_URL')
      }
      const file = form.get('image')
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_IMAGE_BYTES) return fail('Uploaded images must be 5 MB or smaller.', 400)
        const imageBytes = new Uint8Array(await file.arrayBuffer())
        const detected = detectFileType(imageBytes)
        if (!detected || !['image/jpeg', 'image/png', 'image/webp'].includes(detected.mime) || file.type !== detected.mime) {
          return fail('Catalog image must be a valid JPEG, PNG, or WebP image.', 400)
        }
        const uploaded = await uploadToCloudinary(imageBytes, detected, claims.userId, 'catalog')
        try {
          await recordMediaAsset(db, {
            publicId: uploaded.publicId,
            provider: 'cloudinary',
            resourceType: uploaded.resourceType,
            format: uploaded.format,
            bytes: uploaded.bytes,
            ownerId: claims.userId,
            kind: 'catalog',
            storedPath: null,
            url: uploaded.url,
            originalName: sanitizeDisplayName(file.name),
          })
        } catch (assetError) {
          try { await deleteCloudinaryAsset(uploaded.publicId) } catch { /* best effort */ }
          throw assetError
        }
        imageUrl = uploaded.url
      }
      const item = {
        id: uuid(),
        category,
        brand,
        model,
        inches_or_size: inchesOrSize,
        condition,
        price_ngn: priceNgn,
        specs,
        color: color || null,
        description: description || null,
        size_options: sizeOptions || null,
        image_url: imageUrl,
        in_stock: inStock,
        created_at: nowIso(),
      }
      const { error: insertError } = await db.from('catalog_items').insert(item)
      if (insertError) throw insertError
      return json({ item: mapCatalogItem(item) }, 201)
    }

    if (/^\/admin\/catalog\/[\da-f-]{36}$/.test(path) && req.method === 'PATCH') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const id = path.split('/').pop()!
      const form = await readFormData(req, MAX_IMAGE_BYTES + 64 * 1024)
      assertFormFields(form, ['category', 'brand', 'model', 'inchesOrSize', 'color', 'description', 'sizeOptions', 'imageUrl', 'condition', 'priceNgn', 'specs', 'inStock', 'image'])
      const { data: currentItem } = await db.from('catalog_items').select('image_url').eq('id', id).maybeSingle()
      if (!currentItem) return fail('Catalog item not found.', 404)
      const updates: Record<string, unknown> = {}
      const textFields: CatalogTextField[] = ['category', 'brand', 'model', 'inchesOrSize', 'condition', 'specs', 'color', 'description', 'sizeOptions']
      for (const field of textFields) {
        const value = form.get(field)
        if (value === null) continue
        const trimmed = field === 'brand' ? normalizeBrand(String(value).trim()) : String(value).trim()
        const fieldError = catalogTextFieldError(field, trimmed)
        if (fieldError) return fail(fieldError, 400, 'INVALID_CATALOG_FIELD')
        const columnName = field === 'inchesOrSize' ? 'inches_or_size' : field === 'sizeOptions' ? 'size_options' : field
        updates[columnName] = trimmed
      }
      if (form.get('priceNgn') !== null) {
        const price = parseCatalogPriceNgn(form.get('priceNgn'))
        if (price === null) {
          return fail('Price must be a whole number between 1 and 1,000,000,000 naira.', 400, 'INVALID_CATALOG_PRICE')
        }
        updates.price_ngn = price
      }
      if (form.get('inStock') !== null) updates.in_stock = String(form.get('inStock')) === 'true'
      if (form.get('imageUrl') !== null) {
        const imageUrl = String(form.get('imageUrl')).trim()
        if (imageUrl && !(await isAllowedCatalogImageUrl(db, imageUrl, currentItem.image_url))) {
          return fail('Provide a valid product image URL.', 400, 'INVALID_MEDIA_URL')
        }
        updates.image_url = imageUrl || null
      }
      const file = form.get('image')
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_IMAGE_BYTES) return fail('Uploaded images must be 5 MB or smaller.', 400)
        const imageBytes = new Uint8Array(await file.arrayBuffer())
        const detected = detectFileType(imageBytes)
        if (!detected || !['image/jpeg', 'image/png', 'image/webp'].includes(detected.mime) || file.type !== detected.mime) {
          return fail('Catalog image must be a valid JPEG, PNG, or WebP image.', 400)
        }
        const uploaded = await uploadToCloudinary(imageBytes, detected, claims.userId, 'catalog')
        try {
          await recordMediaAsset(db, {
            publicId: uploaded.publicId,
            provider: 'cloudinary',
            resourceType: uploaded.resourceType,
            format: uploaded.format,
            bytes: uploaded.bytes,
            ownerId: claims.userId,
            kind: 'catalog',
            storedPath: null,
            url: uploaded.url,
            originalName: sanitizeDisplayName(file.name),
          })
        } catch (assetError) {
          try { await deleteCloudinaryAsset(uploaded.publicId) } catch { /* best effort */ }
          throw assetError
        }
        updates.image_url = uploaded.url
      }
      if (Object.keys(updates).length === 0) return fail('Provide valid catalog fields to update.', 400)
      const { data: item, error: updateError } = await db
        .from('catalog_items')
        .update(updates)
        .eq('id', id)
        .select()
        .maybeSingle()
      if (updateError) throw updateError
      if (!item) return fail('Catalog item not found.', 404)
      return json({ item: mapCatalogItem(item) })
    }

    if (/^\/admin\/catalog\/[\da-f-]{36}$/.test(path) && req.method === 'DELETE') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const itemId = path.split('/').pop()!
      const { data: existingPlan } = await db
        .from('installment_plans')
        .select('id')
        .eq('catalog_item_id', itemId)
        .maybeSingle()
      if (existingPlan) {
        const { data: item, error } = await db
          .from('catalog_items')
          .update({ in_stock: false })
          .eq('id', itemId)
          .select()
          .maybeSingle()
        if (error) throw error
        if (!item) return fail('Catalog item not found.', 404)
        return json({ item: mapCatalogItem(item) })
      }
      const { error } = await db.from('catalog_items').delete().eq('id', itemId)
      if (error) throw error
      return json({ deleted: true })
    }

    // ---------- notifications ----------
    if (path === '/notifications' && req.method === 'GET') {
      if (!claims) return fail('Authentication required.', 401)
      const signedInAt = claims.signedInAt ?? nowIso()
      const { data, error } = await db
        .from('notifications')
        .select('*')
        .or(`user_id.eq.${claims.userId},user_id.is.null`)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      const { data: readRows } = await db
        .from('notifications')
        .select('id, read_at')
        .eq('user_id', claims.userId)
      const readMap = new Map((readRows ?? []).map((row: Record<string, unknown>) => [row.id, row.read_at]))
      return json({
        timestamp: signedInAt,
        signed_in_at: signedInAt,
        notifications: (data ?? [])
          .map((row: Record<string, unknown>) => ({
            id: row.id,
            title: row.title,
            body: row.body,
            readAt: readMap.get(row.id) ?? (row.user_id ? row.read_at : null),
            createdAt: row.created_at,
            updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
          }))
          .filter((item: { id: string }) => {
            // Broadcast rows carry no read state of their own; read copies live as per-user rows.
            return true
          }),
      })
    }

    if (path === '/notifications/read' && req.method === 'POST') {
      if (!claims) return fail('Authentication required.', 401)
      const parsedIds = notificationsReadSchema.safeParse(await readJson(req))
      if (!parsedIds.success) return fail('Provide the notification ids to mark as read.', 400)
      const ids = parsedIds.data.ids
      const { data: broadcasts } = await db
        .from('notifications')
        .select('id, title, body, created_by_admin_id, created_at')
        .in('id', ids)
        .is('user_id', null)
      const { error: directError } = await db
        .from('notifications')
        .update({ read_at: nowIso() })
        .in('id', ids)
        .eq('user_id', claims.userId)
        .is('read_at', null)
      if (directError) throw directError
      if ((broadcasts ?? []).length) {
        const { error: copyError } = await db.from('notifications').insert(
          (broadcasts as Record<string, unknown>[]).map((row) => ({
            id: uuid(),
            user_id: claims.userId,
            title: row.title,
            body: row.body,
            read_at: nowIso(),
            created_by_admin_id: row.created_by_admin_id,
            created_at: row.created_at,
          })),
        )
        if (copyError) throw copyError
      }
      return json({ ok: true })
    }

    if (path === '/admin/notifications' && req.method === 'GET') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const { data, error } = await db
        .from('notifications')
        .select('*')
        .is('user_id', null)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return json({
        notifications: (data ?? []).map((row: Record<string, unknown>) => ({
          id: row.id,
          title: row.title,
          body: row.body,
          createdAt: row.created_at,
        })),
      })
    }

    if (path === '/admin/notifications' && req.method === 'POST') {
      if (!isAdmin) return fail('Administrator access is required.', 403)
      const parsedNotification = notificationCreateSchema.safeParse(await readJson(req))
      if (!parsedNotification.success) {
        return fail('Enter a title and a message of at least 3 characters.', 400)
      }
      const title = parsedNotification.data.title
      const message = parsedNotification.data.body
      const { data: sent, error: insertError } = await db
        .from('notifications')
        .insert({
          id: uuid(),
          user_id: null,
          title,
          body: message,
          created_by_admin_id: claims.userId,
          created_at: nowIso(),
        })
        .select()
        .single()
      if (insertError) throw insertError
      return json({ notification: { id: sent.id, title: sent.title, body: sent.body, createdAt: sent.created_at } }, 201)
    }

    // ---------- payment webhook receiver (HMAC + timestamp + idempotency) ----------
    if (path === '/webhooks/payments' && req.method === 'POST') {
      const webhookSecret = (Deno.env.get('PAYMENT_WEBHOOK_SECRET') ?? '').trim()
      if (!webhookSecret) return fail('Webhook processing is not configured.', 503)
      const rawBody = await readWebhookRawBody(req)
      const timestampHeader = (req.headers.get('x-webhook-timestamp') ?? '').trim()
      const signatureHeader = (req.headers.get('x-webhook-signature') ?? '').trim().toLowerCase().replace(/^sha256=/, '')
      const timestamp = Number(timestampHeader)
      const nowSeconds = Math.floor(Date.now() / 1000)
      if (!timestampHeader || !Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) {
        return fail('Invalid webhook timestamp.', 401, 'INVALID_SIGNATURE')
      }
      const bodyText = new TextDecoder().decode(rawBody)
      const hmacKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(webhookSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      )
      const signatureBuffer = await crypto.subtle.sign(
        'HMAC',
        hmacKey,
        new TextEncoder().encode(`${timestampHeader}.${bodyText}`),
      )
      const expectedSignature = Array.from(new Uint8Array(signatureBuffer))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
      if (!timingSafeEqual(signatureHeader, expectedSignature)) {
        return fail('Invalid webhook signature.', 401, 'INVALID_SIGNATURE')
      }
      let webhookPayload: unknown
      try {
        webhookPayload = JSON.parse(bodyText)
      } catch {
        return fail('Invalid webhook payload.', 400, 'INVALID_JSON')
      }
      const parsedWebhook = webhookSchema.safeParse(webhookPayload)
      if (!parsedWebhook.success) return fail('Invalid webhook payload.', 400)
      const payloadHash = await sha256Hex(rawBody)
      const { error: webhookInsertError } = await db.from('webhook_events').insert({
        provider: 'payments',
        event_id: parsedWebhook.data.eventId,
        payload_hash: payloadHash,
        received_at: nowIso(),
      })
      if (webhookInsertError) {
        if (webhookInsertError.code === '23505') {
          return json({ received: true, duplicate: true, eventId: parsedWebhook.data.eventId }, 200)
        }
        throw webhookInsertError
      }
      return json({ received: true, eventId: parsedWebhook.data.eventId }, 202)
    }

    return fail('Not found.', 404)
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message, code: error.code ?? 'BAD_REQUEST' }, error.status)
    }
    logIssue(requestId, `${req.method} ${path}`, error)
    return json({
      error: 'An unexpected server error occurred. Please try again.',
      code: 'INTERNAL_ERROR',
      correlationId: requestId,
    }, 500)
  }
})
