import 'dotenv/config'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { eq } from 'drizzle-orm'
import { db } from './db/client.js'
import { users } from './db/schema.js'

export type UserRole = 'USER' | 'CUSTOMER' | 'AGENT' | 'ADMIN'
export type AuthClaims = { userId: string; role: UserRole }

declare global {
  namespace Express {
    interface Request {
      auth?: AuthClaims
    }
  }
}

function loadJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error('JWT_SECRET is required. Copy backend/.env.example to backend/.env.')
  }
  return secret
}
const jwtSecret: string = loadJwtSecret()

export function createToken(claims: AuthClaims): string {
  return jwt.sign({ role: claims.role }, jwtSecret, {
    subject: claims.userId,
    expiresIn: '7d',
  })
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.header('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' })
    return
  }

  let payload: string | jwt.JwtPayload
  try {
    payload = jwt.verify(token, jwtSecret)
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' })
    return
  }
  if (typeof payload === 'string' || typeof payload.sub !== 'string') {
    res.status(401).json({ error: 'Invalid authentication token.' })
    return
  }
  void db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, payload.sub))
    .then(([user]) => {
      if (!user) {
        res.status(401).json({ error: 'Account no longer exists.' })
        return
      }
      req.auth = { userId: user.id, role: user.role }
      next()
    })
    .catch(next)
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.auth?.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrator access is required.' })
    return
  }
  next()
}

export function requireApproved(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.auth?.role === 'ADMIN') {
    next()
    return
  }
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' })
    return
  }
  void db
    .select({
      activationStatus: users.activationStatus,
      monthlyChargeDueAt: users.monthlyChargeDueAt,
    })
    .from(users)
    .where(eq(users.id, req.auth.userId))
    .then(([user]) => {
      if (!user) {
        res.status(401).json({ error: 'Account no longer exists.' })
        return
      }
      if (user.activationStatus !== 'APPROVED') {
        res.status(403).json({
          error: 'Account activation is required to use this feature.',
          code: 'ACTIVATION_REQUIRED',
        })
        return
      }
      if (user.monthlyChargeDueAt && user.monthlyChargeDueAt <= new Date()) {
        res.status(403).json({
          error: 'Your ₦2,000 monthly service charge is due. Submit payment for Admin approval to restore access.',
          code: 'MONTHLY_PAYMENT_REQUIRED',
        })
        return
      }
      next()
    })
    .catch(next)
}

export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, () => requireAdmin(req, res, next))
}

export function requireApprovedAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, () => requireApproved(req, res, next))
}
