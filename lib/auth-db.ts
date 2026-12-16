// ============================================================
// lib/auth-db.ts — Comptes admin stockés en base
// ============================================================
// Ce module est chargé DYNAMIQUEMENT depuis lib/auth.ts, uniquement
// dans le runtime Node. Il ne doit donc jamais être importé par le
// middleware Edge.
// ============================================================

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Role } from '@/lib/session'

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: string,
  keylen: number
) => Promise<Buffer>

/** Hash de mot de passe au format `scrypt:<sel>:<hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const derived = await scrypt(password, salt, 64)
  return `scrypt:${salt}:${derived.toString('hex')}`
}

/** Vérification à temps constant d'un mot de passe haché. */
export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const [scheme, salt, hex] = stored.split(':')
  if (scheme !== 'scrypt' || !salt || !hex) return false

  const expected = Buffer.from(hex, 'hex')
  if (expected.length === 0) return false

  const actual = await scrypt(password, salt, expected.length)
  if (actual.length !== expected.length) return false

  return timingSafeEqual(expected, actual)
}

/**
 * Crée ou met à jour un compte admin en base.
 * Utilisé par `npm run db:seed:admin`.
 */
export async function upsertAdmin(input: {
  email: string
  password: string
  name?: string
  role?: Role
  poste?: string
}): Promise<{ email: string; created: boolean }> {
  const { prisma } = await import('@/lib/prisma')

  const email = input.email.trim().toLowerCase()
  if (!email || !input.password) {
    throw new Error('Email et mot de passe requis.')
  }

  const passwordHash = await hashPassword(input.password)
  const existing = await prisma.admin.findUnique({ where: { email } })

  await prisma.admin.upsert({
    where: { email },
    update: {
      passwordHash,
      name: input.name?.trim() || existing?.name || 'Administrateur',
      role: input.role ?? existing?.role ?? 'ADMIN',
      poste: input.poste?.trim() || existing?.poste || 'Administrateur CLUB AI ULBu',
      actif: true,
    },
    create: {
      email,
      passwordHash,
      name: input.name?.trim() || 'Administrateur',
      role: input.role ?? 'ADMIN',
      poste: input.poste?.trim() || 'Administrateur CLUB AI ULBu',
      actif: true,
    },
  })

  return { email, created: !existing }
}

/** Authentifie contre la table `admins`. */
export async function authenticateInDb(
  email: string,
  password: string
): Promise<{
  sub: string
  name: string
  email: string
  role: Role
  poste: string
  exp: number
} | null> {
  const { prisma } = await import('@/lib/prisma')
  const normalized = email.trim().toLowerCase()
  if (!normalized || !password) return null

  const admin = await prisma.admin.findUnique({ where: { email: normalized } })
  if (!admin || !admin.actif) return null

  const ok = await verifyPassword(password, admin.passwordHash)
  if (!ok) return null

  return {
    sub: admin.email,
    name: admin.name,
    email: admin.email,
    role: admin.role as Role,
    poste: admin.poste,
    exp: Date.now() + 8 * 60 * 60 * 1000,
  }
}
