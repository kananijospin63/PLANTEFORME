// ============================================================
// POST /api/auth/login — ouvre une session administrateur
// ============================================================

import { NextResponse } from 'next/server'
import {
  authenticate,
  authConfigStatus,
  encodeSession,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from '@/lib/auth'

export async function POST(request: Request) {
  // ── Configuration incomplète : on refuse explicitement ────
  // Sans ce garde-fou, `encodeSession` lèverait une exception et
  // l'utilisateur verrait une erreur 500 opaque.
  const config = authConfigStatus()
  if (!config.ready) {
    console.error(
      '[auth] Connexion impossible — variables manquantes :',
      config.missing.join(', ')
    )
    return NextResponse.json(
      {
        success: false,
        message:
          "L'espace d'administration n'est pas encore configuré. " +
          'Variables manquantes : ' +
          config.missing.join(', ') +
          '.',
      },
      { status: 503 }
    )
  }

  let body: { email?: string; password?: string }

  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, message: 'Requête invalide.' },
      { status: 400 }
    )
  }

  const email = (body.email ?? '').trim()
  const password = body.password ?? ''

  if (!email || !password) {
    return NextResponse.json(
      { success: false, message: 'Email et mot de passe requis.' },
      { status: 400 }
    )
  }

  const user = await authenticate(email, password)

  if (!user) {
    return NextResponse.json(
      { success: false, message: 'Email ou mot de passe incorrect.' },
      { status: 401 }
    )
  }

  const response = NextResponse.json({ success: true, data: user })

  try {
    response.cookies.set({
      name: SESSION_COOKIE,
      value: await encodeSession(user),
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE,
      secure: process.env.NODE_ENV === 'production',
    })
  } catch (error) {
    console.error('[auth] Signature de session impossible', error)
    return NextResponse.json(
      { success: false, message: 'Configuration de session invalide.' },
      { status: 503 }
    )
  }

  return response
}
