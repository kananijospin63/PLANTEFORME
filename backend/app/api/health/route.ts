// ============================================================
// GET /api/health — Diagnostic du backend
// ============================================================
// Répond aux questions qui coûtent le plus de temps quand le
// frontend n'arrive pas à joindre le backend :
//   - la base est-elle joignable ?
//   - les formations sont-elles semées et ouvertes ?
//   - les intégrations (Make, SMTP) sont-elles configurées ?
//
// Aucune valeur secrète n'est exposée : uniquement des booléens.
// ============================================================

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type Etat = 'ok' | 'error'

interface HealthResponse {
  status: 'ok' | 'degraded'
  service: 'backend'
  database: {
    reachable: Etat
    message?: string
  }
  formations: {
    total: number
    actives: number
    slugsActifs: string[]
  } | null
  integrations: {
    makeInscription: boolean
    makeValidation: boolean
    smtp: boolean
  }
  horodatage: string
}

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const horodatage = new Date().toISOString()

  const integrations = {
    makeInscription: Boolean(process.env.MAKE_WEBHOOK_URL),
    makeValidation:  Boolean(process.env.MAKE_WEBHOOK_VALIDATION_URL),
    smtp:            Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
  }

  try {
    const formations = await prisma.formation.findMany({
      select: { slug: true, statut: true },
      orderBy: { createdAt: 'asc' },
    })

    const actives = formations.filter((f) => f.statut === 'ACTIVE')

    const body: HealthResponse = {
      status: actives.length > 0 ? 'ok' : 'degraded',
      service: 'backend',
      database: { reachable: 'ok' },
      formations: {
        total: formations.length,
        actives: actives.length,
        slugsActifs: actives.map((f) => f.slug),
      },
      integrations,
      horodatage,
    }

    return NextResponse.json(body, {
      status: actives.length > 0 ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    logger.server.error('GET /api/health', error)

    const body: HealthResponse = {
      status: 'degraded',
      service: 'backend',
      database: {
        reachable: 'error',
        message:
          "La base de données est injoignable ou les migrations n'ont pas été appliquées.",
      },
      formations: null,
      integrations,
      horodatage,
    }

    return NextResponse.json(body, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
