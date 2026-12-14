// ============================================================
// POST /api/inscriptions — Crée une nouvelle inscription
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import { inscriptionSchema } from '@/lib/validations'
import { createInscription, listInscriptions } from '@/services/inscription.service'
import {
  FormationNotFoundError,
  FormationInactiveError,
} from '@/services/formation.service'
import { DoublonInscriptionError } from '@/services/inscription.service'
import {
  created,
  badRequest,
  notFound,
  conflict,
  fromZodError,
  serverError,
  serviceUnavailable,
} from '@/lib/responses'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

// Taille max du body : 64 Ko
const MAX_BODY_SIZE = 64 * 1024

export async function POST(request: NextRequest): Promise<NextResponse> {
  // ── 1. Vérifier Content-Type ──────────────────────────────
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    return badRequest('Le Content-Type doit être application/json.')
  }

  // ── 2. Lire le body avec limite de taille ─────────────────
  let rawBody: string
  try {
    rawBody = await request.text()
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_SIZE) {
      return badRequest('La taille de la requête dépasse la limite autorisée (64 Ko).')
    }
  } catch {
    return badRequest('Impossible de lire le corps de la requête.')
  }

  // ── 3. Parser le JSON ─────────────────────────────────────
  let body: unknown
  try {
    body = JSON.parse(rawBody)
  } catch {
    return badRequest('Le corps de la requête contient un JSON invalide.')
  }

  // ── 4. Valider avec Zod ───────────────────────────────────
  let input: ReturnType<typeof inscriptionSchema.parse>
  try {
    input = inscriptionSchema.parse(body)
  } catch (error) {
    if (error instanceof ZodError) {
      logger.validation.error('POST /api/inscriptions', error.issues[0]?.message ?? '')
      return fromZodError(error)
    }
    return badRequest('Les données envoyées sont invalides.')
  }

  // ── 5. Créer l'inscription ────────────────────────────────
  try {
    const result = await createInscription(input)
    return created(result.data, result.message)
  } catch (error) {
    // Formation introuvable
    if (error instanceof FormationNotFoundError) {
      return notFound(error.message)
    }

    // Formation existante mais non ouverte aux inscriptions
    // (statut COMPLETE ou ANNULEE) — tombait dans le catch final
    // et renvoyait un 500 indéchiffrable.
    if (error instanceof FormationInactiveError) {
      logger.warn('Inscription refusée — formation fermée', {
        route: 'POST /api/inscriptions',
        error: error.message,
      })
      return conflict(error.message)
    }

    // Doublon
    if (error instanceof DoublonInscriptionError) {
      return conflict('Vous etes deja inscrit a cette formation.')
    }

    // Contrainte d'unicité (course entre deux soumissions)
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        logger.warn('Violation de contrainte unique à l\'inscription', {
          route: 'POST /api/inscriptions',
          target: String(error.meta?.target ?? ''),
        })
        return conflict('Vous etes deja inscrit a cette formation.')
      }

      if (error.code === 'P2021' || error.code === 'P2022') {
        logger.server.error('POST /api/inscriptions — schéma incomplet', error)
        return serviceUnavailable(
          "Le service d'inscription n'est pas encore disponible. Merci de nous contacter sur WhatsApp."
        )
      }
    }

    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError
    ) {
      logger.server.error('POST /api/inscriptions — base injoignable', error)
      return serviceUnavailable(
        "Le service d'inscription est momentanément indisponible. Veuillez réessayer dans quelques instants."
      )
    }

    // Erreur serveur
    logger.server.error('POST /api/inscriptions', error)
    return serverError()
  }
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204 })
}

// ============================================================
// GET /api/inscriptions — Liste les inscriptions (espace admin)
// ============================================================
// Les pages /admin/inscriptions et /admin/participants s'appuyaient
// sur `data/admin.ts`, un jeu de démonstration : les vraies
// inscriptions n'étaient visibles nulle part.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = request.nextUrl

  const statutRaw = searchParams.get('statut')
  const statut =
    statutRaw === 'EN_ATTENTE' || statutRaw === 'CONFIRMEE' || statutRaw === 'ANNULEE'
      ? statutRaw
      : undefined

  const page  = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') ?? '50', 10) || 50))

  try {
    const result = await listInscriptions({
      page,
      limit,
      search:    searchParams.get('search')?.trim() || undefined,
      statut,
      formation: searchParams.get('formation')?.trim() || undefined,
    })

    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientInitializationError) {
      logger.server.error('GET /api/inscriptions — base injoignable', error)
      return serviceUnavailable(
        "Le service est momentanément indisponible. Veuillez réessayer dans quelques instants."
      )
    }
    logger.server.error('GET /api/inscriptions', error)
    return serverError()
  }
}
