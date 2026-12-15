// ============================================================
// lib/auth.ts — Authentification admin (runtime Node)
// ============================================================
// Les comptes sont stockés dans la table `admins` de Neon, avec un
// mot de passe haché (scrypt). Plus aucun identifiant en dur ni dans
// les variables d'environnement.
//
// Ce module charge Prisma et node:crypto : il ne doit PAS être importé
// par le middleware. Pour lire/écrire le cookie, utiliser lib/session.ts.
// ============================================================

import { authenticateInDb } from '@/lib/auth-db'
import { SESSION_MAX_AGE, type SessionUser } from '@/lib/session'

// Les fonctions de session restent disponibles via cet import pour le
// code serveur existant (/api/auth/login, /api/health, pages admin).
export * from '@/lib/session'

/** Vérifie les identifiants contre la table `admins`. */
export async function authenticate(
  email: string,
  password: string
): Promise<SessionUser | null> {
  const user = await authenticateInDb(email, password)
  if (!user) return null

  return { ...user, exp: Date.now() + SESSION_MAX_AGE * 1000 }
}
