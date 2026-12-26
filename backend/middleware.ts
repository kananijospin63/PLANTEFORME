// ============================================================
// Middleware — CORS pour l'API du backend Render
// ============================================================
// Le frontend est servi par Vercel sur un autre domaine : sans ces
// en-têtes, le navigateur bloque chaque requête (preflight OPTIONS
// puis requête réelle).
//
// Origines autorisées :
//   - FRONTEND_URL (peut contenir plusieurs valeurs séparées par des virgules)
//   - les domaines connus de la plateforme, en repli
//   - toute origine `*.vercel.app` (aperçus / branches de prévisualisation)
//
// Aucun cookie n'est utilisé côté backend : l'authentification vit sur
// Vercel. On n'active donc pas `Access-Control-Allow-Credentials`.
// ============================================================

import { NextResponse, type NextRequest } from 'next/server'

const FALLBACK_ORIGINS = [
  'https://club-ia-ulbu.vercel.app',
  'https://planteforme.vercel.app',
  'https://planteforme-skxu.vercel.app',
  'https://planteforme-q4fc.vercel.app',
  'http://localhost:3000',
]

function allowedOrigins(): string[] {
  const fromEnv = (process.env.FRONTEND_URL ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)

  return Array.from(new Set([...fromEnv, ...FALLBACK_ORIGINS]))
}

/**
 * Toute origine Vercel (`*.vercel.app`) est autorisée : les URL de
 * prévisualisation changent à chaque déploiement et une origine oubliée
 * provoque un échec CORS silencieux côté navigateur ("Failed to fetch"),
 * alors même que le backend répond normalement.
 */
function isAllowedOrigin(origin: string): boolean {
  if (allowedOrigins().includes(origin)) return true
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && url.hostname.endsWith('.vercel.app')
  } catch {
    return false
  }
}

function applyCors(response: NextResponse, origin: string): NextResponse {
  response.headers.set('Access-Control-Allow-Origin', origin)
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type')
  response.headers.set('Access-Control-Max-Age', '86400')
  // La réponse dépend de l'origine : indispensable pour ne pas servir
  // à tort une réponse mise en cache pour un autre domaine.
  response.headers.set('Vary', 'Origin')
  return response
}

export function middleware(request: NextRequest): NextResponse {
  const origin = (request.headers.get('origin') ?? '').replace(/\/+$/, '')
  const autorise = origin !== '' && isAllowedOrigin(origin)

  // ── Preflight ────────────────────────────────────────────
  if (request.method === 'OPTIONS') {
    if (!autorise) {
      return new NextResponse(null, { status: 403 })
    }
    return applyCors(new NextResponse(null, { status: 204 }), origin)
  }

  // ── Requête réelle ───────────────────────────────────────
  // Une origine inconnue n'est pas bloquée côté serveur : le
  // navigateur appliquera lui-même l'absence d'en-tête CORS. Les
  // clients hors navigateur (curl, Make) continuent de fonctionner.
  const response = NextResponse.next()
  return autorise ? applyCors(response, origin) : response
}

export const config = {
  matcher: '/api/:path*',
}
