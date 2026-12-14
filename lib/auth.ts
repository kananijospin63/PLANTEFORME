// ============================================================
// CLUB AI — Authentification de l'espace d'administration
// ============================================================
// Les comptes ne sont PLUS définis dans le code : ils proviennent
// exclusivement des variables d'environnement. Ce fichier est
// versionné sur un dépôt public — aucun identifiant ne doit y
// apparaître.
//
// Variables attendues (voir .env.example) :
//   AUTH_SECRET        secret HMAC des sessions  — OBLIGATOIRE en production
//   ADMIN_EMAIL        email de l'administrateur
//   ADMIN_PASSWORD     mot de passe de l'administrateur
//   ADMIN_NAME         nom affiché (optionnel)
//   FORMATEUR_EMAIL    email du formateur (optionnel)
//   FORMATEUR_PASSWORD mot de passe du formateur (optionnel)
//   FORMATEUR_NAME     nom affiché (optionnel)
//
// Comportement si la configuration est incomplète :
//   - en production : on échoue FERMÉ (aucune session ne peut être
//     créée ni vérifiée), sans faire planter l'application ;
//   - en développement : un secret local de repli évite de bloquer
//     le travail sur le poste.
// ============================================================

export const SESSION_COOKIE = 'clubai_session'

/** Durée de vie d'une session : 8 heures. */
export const SESSION_MAX_AGE = 60 * 60 * 8

export type Role = 'ADMIN' | 'FORMATEUR'

export interface SessionUser {
  sub: string
  name: string
  email: string
  role: Role
  poste: string
  /** Timestamp d'expiration (ms) */
  exp: number
}

export interface Account {
  email: string
  password: string
  name: string
  role: Role
  poste: string
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrateur',
  FORMATEUR: 'Formateur',
}

// ------------------------------------------------------------
// Comptes — lus depuis l'environnement, jamais codés en dur
// ------------------------------------------------------------

function readAccounts(): Account[] {
  const accounts: Account[] = []

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? ''
  const adminPassword = process.env.ADMIN_PASSWORD ?? ''
  if (adminEmail && adminPassword) {
    accounts.push({
      email: adminEmail,
      password: adminPassword,
      name: process.env.ADMIN_NAME?.trim() || 'Administrateur',
      role: 'ADMIN',
      poste: 'Administrateur CLUB AI',
    })
  }

  const formateurEmail = process.env.FORMATEUR_EMAIL?.trim().toLowerCase() ?? ''
  const formateurPassword = process.env.FORMATEUR_PASSWORD ?? ''
  if (formateurEmail && formateurPassword) {
    accounts.push({
      email: formateurEmail,
      password: formateurPassword,
      name: process.env.FORMATEUR_NAME?.trim() || 'Formateur',
      role: 'FORMATEUR',
      poste: 'Formateur IA',
    })
  }

  return accounts
}

// ------------------------------------------------------------
// Configuration
// ------------------------------------------------------------

/**
 * Secret de repli, utilisé UNIQUEMENT hors production.
 * En production, son absence est traitée comme une configuration
 * invalide : aucune session n'est signée ni acceptée.
 */
const DEV_ONLY_SECRET = 'club-ai-dev-only-secret'

function getSecret(): string | null {
  const configured = process.env.AUTH_SECRET?.trim()
  if (configured) return configured
  if (process.env.NODE_ENV !== 'production') return DEV_ONLY_SECRET
  return null
}

export interface AuthConfigStatus {
  ready: boolean
  /** Variables manquantes, sans leur valeur (diagnostic). */
  missing: string[]
}

/**
 * Indique si l'authentification est utilisable.
 * Exposé par /api/health pour diagnostiquer un blocage de connexion.
 */
export function authConfigStatus(): AuthConfigStatus {
  const missing: string[] = []

  if (!getSecret()) missing.push('AUTH_SECRET')
  if (readAccounts().length === 0) missing.push('ADMIN_EMAIL / ADMIN_PASSWORD')

  return { ready: missing.length === 0, missing }
}

// ------------------------------------------------------------
// Encodage / décodage du cookie de session (base64url + HMAC)
// ------------------------------------------------------------
// Le cookie est SIGNÉ (HMAC-SHA256) : un cookie fabriqué côté client
// est rejeté. On utilise l'API Web Crypto, disponible à la fois dans
// le runtime Node et dans le middleware (Edge).

function secretBytes(): Uint8Array | null {
  const secret = getSecret()
  if (!secret) return null
  return new TextEncoder().encode(secret)
}

/**
 * Encode des octets en base64url.
 *
 * `btoa` est indispensable : sans lui, la chaîne produite contient des
 * caractères de code 0-255. La couche HTTP les ré-encode en UTF-8, et
 * la valeur relue ne correspond plus à celle signée — la session était
 * donc systématiquement rejetée. `btoa` garantit une sortie ASCII pure.
 */
function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function toBase64Url(value: string): string {
  return bytesToBase64Url(new TextEncoder().encode(value))
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/** Signature HMAC-SHA256 du payload, encodée en base64url. */
async function sign(payload: string): Promise<string | null> {
  const bytes = secretBytes()
  if (!bytes) return null

  const key = await crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload)
  )
  return bytesToBase64Url(new Uint8Array(signature))
}

/** Comparaison à temps constant (évite les attaques temporelles). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/** Sérialise la session : `<payload>.<signature>` */
export async function encodeSession(user: SessionUser): Promise<string> {
  const payload = toBase64Url(JSON.stringify(user))
  const signature = await sign(payload)

  if (!signature) {
    // Configuration incomplète : on refuse de signer plutôt que de
    // produire un cookie vérifiable avec un secret prévisible.
    throw new Error('AUTH_SECRET non configuré : impossible de signer la session.')
  }

  return `${payload}.${signature}`
}

/**
 * Vérifie la signature puis l'expiration.
 * Retourne null pour tout cookie absent, forgé, altéré ou expiré,
 * ainsi que si la configuration du secret est incomplète.
 */
export async function decodeSession(
  token: string | undefined | null
): Promise<SessionUser | null> {
  if (!token) return null

  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null

  try {
    const expected = await sign(payload)
    if (!expected) return null
    if (!safeEqual(signature, expected)) return null

    const parsed = JSON.parse(fromBase64Url(payload)) as SessionUser

    if (!parsed?.email || !parsed?.exp) return null
    if (parsed.exp < Date.now()) return null

    return parsed
  } catch {
    return null
  }
}

/** Vérifie les identifiants et renvoie la session correspondante. */
export function authenticate(email: string, password: string): SessionUser | null {
  const normalized = email.trim().toLowerCase()
  const account = readAccounts().find((a) => a.email === normalized)

  if (!account) return null
  if (!safeEqual(account.password, password)) return null

  return {
    sub: account.email,
    name: account.name,
    email: account.email,
    role: account.role,
    poste: account.poste,
    exp: Date.now() + SESSION_MAX_AGE * 1000,
  }
}
