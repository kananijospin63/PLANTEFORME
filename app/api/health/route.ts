// ============================================================
// GET /api/health — Diagnostic de la plateforme
// ============================================================
// Répond aux questions qui coûtent le plus de temps en production :
//   - la base est-elle joignable ?
//   - les tables existent-elles (migrations appliquées) ?
//   - les formations sont-elles semées et ouvertes aux inscriptions ?
//
// Ne renvoie aucune donnée personnelle ni secret. Un formulaire
// d'inscription qui échoue s'explique presque toujours ici.
// ============================================================

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { authConfigStatus } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

type Etat = 'ok' | 'error'

interface HealthResponse {
  status: 'ok' | 'degraded'
  database: {
    reachable: Etat
    message?: string
  }
  formations: {
    total: number
    actives: number
    /** Slugs réellement ouverts aux inscriptions. */
    slugsActifs: string[]
  } | null
  /** L'espace /admin est-il utilisable ? Aucune valeur n'est exposée. */
  auth: {
    ready: boolean
    missing: string[]
  }
  horodatage: string
}

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const horodatage = new Date().toISOString()
  const auth = authConfigStatus()

  try {
    const formations = await prisma.formation.findMany({
      select: { slug: true, statut: true },
      orderBy: { createdAt: 'asc' },
    })

    const actives = formations.filter((f) => f.statut === 'ACTIVE')

    const body: HealthResponse = {
      status: actives.length > 0 && auth.ready ? 'ok' : 'degraded',
      database: { reachable: 'ok' },
      formations: {
        total: formations.length,
        actives: actives.length,
        slugsActifs: actives.map((f) => f.slug),
      },
      auth,
      horodatage,
    }

    return NextResponse.json(body, {
      status: actives.length > 0 ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    logger.server.error('GET /api/health', error)

    // Le détail technique reste dans les logs serveur : on n'expose
    // ni la chaîne de connexion ni la structure interne au public.
    const body: HealthResponse = {
      status: 'degraded',
      database: {
        reachable: 'error',
        message:
          "La base de données est injoignable ou les migrations n'ont pas été appliquées.",
      },
      formations: null,
      auth,
      horodatage,
    }

    return NextResponse.json(body, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
