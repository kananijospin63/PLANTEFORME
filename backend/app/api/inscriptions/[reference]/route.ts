// ============================================================
// DELETE /api/inscriptions/[reference]
// ============================================================
// Supprime définitivement une inscription ET le participant associé
// de la base de données (action admin, irréversible).
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import {
  supprimerInscription,
  InscriptionNotFoundError,
} from '@/services/inscription.service'
import { isValidReference } from '@/lib/reference'
import { ok, badRequest, notFound, serviceUnavailable, serverError } from '@/lib/responses'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { reference: string } }
): Promise<NextResponse> {
  const reference = (params.reference ?? '').trim().toUpperCase()

  if (!isValidReference(reference)) {
    return badRequest(`La reference "${reference}" est invalide.`)
  }

  try {
    const result = await supprimerInscription(reference)
    return ok(
      result,
      `Inscription ${reference} et participant ${result.prenom} ${result.nom} supprimés de la base.`
    )
  } catch (error) {
    if (error instanceof InscriptionNotFoundError) {
      return notFound(error.message)
    }

    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError
    ) {
      logger.server.error('DELETE /api/inscriptions/[reference] — base injoignable', error)
      return serviceUnavailable(
        'Le service est momentanément indisponible. Veuillez réessayer dans quelques instants.'
      )
    }

    logger.server.error('DELETE /api/inscriptions/[reference]', error)
    return serverError()
  }
}

export async function OPTIONS(): Promise<NextResponse> {
  return new NextResponse(null, { status: 204 })
}
