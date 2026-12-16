// ============================================================
// POST /api/inscriptions/[reference]/renvoyer
// ============================================================
// Renvoie l'email de confirmation d'une inscription déjà validée.
// Utilisé quand MAKE_WEBHOOK_VALIDATION_URL était absente lors de
// la validation initiale : le statut reste CONFIRMEE, seul l'envoi
// est réessayé.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import {
  renvoyerConfirmation,
  InscriptionNotFoundError,
} from '@/services/inscription.service'
import { isValidReference } from '@/lib/reference'
import { ok, badRequest, notFound, serverError } from '@/lib/responses'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

export async function POST(
  _request: NextRequest,
  { params }: { params: { reference: string } }
): Promise<NextResponse> {

  const reference = (params.reference ?? '').trim().toUpperCase()

  if (!isValidReference(reference)) {
    return badRequest(`La reference "${reference}" est invalide.`)
  }

  try {
    const result = await renvoyerConfirmation(reference)

    const message = result.make.success
      ? 'Email de confirmation renvoye au participant.'
      : "L'email n'a pas pu etre envoye : " + (result.make.error ?? 'webhook Make indisponible')

    return ok(result, message)
  } catch (error) {
    if (error instanceof InscriptionNotFoundError) {
      return notFound(error.message)
    }

    logger.server.error('POST /api/inscriptions/[reference]/renvoyer', error)
    return serverError()
  }
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204 })
}
