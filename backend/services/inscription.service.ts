// ============================================================
// services/inscription.service.ts — Service des inscriptions
// ============================================================

import { prisma }                    from '@/lib/prisma'
import { generateReference }          from '@/lib/reference'
import {
  buildMakePayload,
  buildValidationPayload,
  sendRegistrationToMake,
  sendValidationToMake,
}                                     from '@/lib/make'
import { logger, maskEmail }          from '@/lib/logger'
import { getWhatsappGroup }           from '@/lib/whatsapp-groups'
import { upsertParticipant }          from '@/services/participant.service'
import {
  assertFormationExists,
  FormationNotFoundError,
}                                     from '@/services/formation.service'
import type {
  InscriptionRequest,
  InscriptionCreatedResponse,
}                                     from '@/types/api'
import type { Formation, Participant } from '@prisma/client'

// ── Erreurs métier ────────────────────────────────────────────

export class DoublonInscriptionError extends Error {
  constructor() {
    super('Vous etes deja inscrit a cette formation.')
    this.name = 'DoublonInscriptionError'
  }
}

export class InscriptionNotFoundError extends Error {
  constructor(reference: string) {
    super(`Aucune inscription ne correspond a la reference "${reference}".`)
    this.name = 'InscriptionNotFoundError'
  }
}

// ── Helpers ───────────────────────────────────────────────────

/**
 * `Formation.lieu` est une colonne Json : on normalise la forme pour
 * que le payload Make ne dépende pas du contenu réellement en base.
 */
function normalizeLieu(value: unknown): {
  nom: string; adresse: string; ville: string; pays: string
} {
  const lieu = (value ?? {}) as Partial<{
    nom: string; adresse: string; ville: string; pays: string
  }>
  return {
    nom:     lieu.nom     ?? '',
    adresse: lieu.adresse ?? '',
    ville:   lieu.ville   ?? '',
    pays:    lieu.pays    ?? '',
  }
}

// ── Logique principale ────────────────────────────────────────

/**
 * Crée une inscription complète.
 *
 * Étapes :
 *  1. Valider la formation (existe + active)
 *  2. Créer/mettre à jour le participant
 *  3. Vérifier les doublons
 *  4. Générer la référence unique
 *  5. Créer l'inscription en base
 *  6. Construire le payload Make complet
 *  7. Appeler Make (asynchrone, non bloquant)
 *  8. Retourner la réponse au frontend
 */
export async function createInscription(
  data: InscriptionRequest
): Promise<InscriptionCreatedResponse> {

  // ── 1. Vérifier la formation ──────────────────────────────
  // `assertFormationExists` lève FormationNotFoundError /
  // FormationInactiveError : on laisse remonter l'erreur métier
  // telle quelle, la route API la traduit en réponse HTTP.
  const formation: Formation = await assertFormationExists(data.formationSlug)

  // ── 2. Créer / récupérer le participant ───────────────────
  const participant: Participant = await upsertParticipant(data)

  // ── 3. Vérifier les doublons ──────────────────────────────
  const existing = await prisma.inscription.findUnique({
    where: {
      unique_participant_formation: {
        participantId: participant.id,
        formationId:   formation.id,
      },
    },
    select: { id: true, reference: true },
  })

  if (existing) {
    logger.inscription.duplicate(data.formationSlug, maskEmail(data.email))
    throw new DoublonInscriptionError()
  }

  // ── 4. Générer la référence ───────────────────────────────
  const reference = await generateReference()

  // ── 5. Créer l'inscription en base ───────────────────────
  const lieu = normalizeLieu(formation.lieu)

  const inscription = await prisma.inscription.create({
    data: {
      reference,
      motivation: data.motivation,
      statut:     'EN_ATTENTE',
      participantId: participant.id,
      formationId:   formation.id,
    },
    include: { formation: true, participant: true },
  })

  logger.inscription.created(reference, data.formationSlug, maskEmail(data.email))

  // ── 6. Construire le payload Make complet ─────────────────
  const makePayload = buildMakePayload({
    reference,
    nom:          participant.nom,
    prenom:       participant.prenom,
    email:        participant.email,
    telephone:    participant.telephone,
    fonction:     participant.fonction,
    entreprise:   participant.entreprise ?? '',
    niveauIA:     participant.niveauIA,
    formationTitre: formation.titre,
    formationSlug:  formation.slug,
    date:         formation.date,
    heureDebut:   formation.heureDebut,
    heureFin:     formation.heureFin,
    lieuNom:      lieu.nom,
    lieuVille:    lieu.ville,
    prix:         formation.prixAffiche,
    motivation:   data.motivation,
    createdAt:    inscription.createdAt.toISOString(),
  })

  // ── 7. Appel Make — asynchrone, non bloquant ─────────────
  // Si Make échoue → inscription conservée en base, erreur loggée.
  sendRegistrationToMake(makePayload)
    .then((result) => {
      if (result.success) {
        return prisma.inscription.update({
          where: { id: inscription.id },
          data: {
            makeNotified:   true,
            makeNotifiedAt: new Date(),
          },
        })
      } else {
        logger.warn('Make non notifié — inscription conservée', {
          reference,
          error: result.error,
        })
      }
    })
    .catch((err) => {
      logger.server.error('inscription.service.makeCallback', err)
    })

  // ── 8. Retourner la réponse ───────────────────────────────
  return {
    success: true,
    reference,
    message: "Votre inscription a ete enregistree avec succes. Un email de confirmation vous sera envoye.",
    data: {
      id: inscription.id,
      reference,
      formation: {
        titre:      formation.titre,
        date:       formation.date,
        heureDebut: formation.heureDebut,
        heureFin:   formation.heureFin,
        lieu,
        prixAffiche: formation.prixAffiche,
      },
      participant: {
        nom:    participant.nom,
        prenom: participant.prenom,
        email:  participant.email,
      },
      // Lien du groupe WhatsApp de la formation : permet à la page de
      // confirmation d'afficher le bouton « Rejoindre le groupe ».
      whatsappGroupUrl: getWhatsappGroup(formation.slug),
      statut:    inscription.statut,
      createdAt: inscription.createdAt.toISOString(),
    },
  }
}

// ── Validation d'une inscription ──────────────────────────────

export interface ValidationInscriptionResult {
  reference:     string
  statut:        'CONFIRMEE'
  /** true si l'inscription était déjà confirmée (aucun email renvoyé). */
  dejaConfirmee: boolean
  make: {
    success: boolean
    error?:  string
  }
}

/**
 * Confirme une inscription et déclenche le scénario Make n°2.
 *
 * Idempotent : si l'inscription est déjà CONFIRMEE, aucun second
 * email n'est envoyé — on retourne simplement le statut courant.
 * Un échec Make ne remet pas en cause la validation : le statut
 * CONFIRMEE est déjà persisté et l'admin peut réessayer plus tard.
 */
export async function validerInscription(
  reference: string,
  options: { force?: boolean } = {}
): Promise<ValidationInscriptionResult> {

  const inscription = await prisma.inscription.findUnique({
    where:   { reference },
    include: { formation: true, participant: true },
  })

  if (!inscription) {
    throw new InscriptionNotFoundError(reference)
  }

  const dejaConfirmee = inscription.statut === 'CONFIRMEE'

  // ── Déjà confirmée sans force : rien à envoyer ───────────
  // `force` permet de renvoyer l'email quand le webhook Make
  // n'était pas configuré au moment de la première validation.
  if (dejaConfirmee && !options.force) {
    logger.info('Inscription deja confirmee — email non renvoye', { reference })
    return {
      reference,
      statut:        'CONFIRMEE',
      dejaConfirmee: true,
      make:          { success: true },
    }
  }

  // ── 1. Persister la validation (ou reprendre le statut) ──
  const updated = dejaConfirmee
    ? inscription
    : await prisma.inscription.update({
        where: { reference },
        data:  { statut: 'CONFIRMEE' },
      })

  logger.info(options.force && dejaConfirmee
    ? 'Renvoi force de l email de confirmation'
    : 'Inscription confirmee', { reference })

  // ── 2. Construire le payload de confirmation ─────────────
  const { participant, formation } = inscription
  const lieu = normalizeLieu(formation.lieu)

  const payload = buildValidationPayload({
    reference,
    nom:          participant.nom,
    prenom:       participant.prenom,
    email:        participant.email,
    telephone:    participant.telephone,
    fonction:     participant.fonction,
    entreprise:   participant.entreprise ?? '',
    niveauIA:     participant.niveauIA,
    formationTitre: formation.titre,
    formationSlug:  formation.slug,
    date:         formation.date,
    heureDebut:   formation.heureDebut,
    heureFin:     formation.heureFin,
    lieuNom:      lieu.nom,
    lieuVille:    lieu.ville,
    prix:         formation.prixAffiche,
    motivation:   inscription.motivation,
    createdAt:    inscription.createdAt.toISOString(),
    confirmeeAt:  updated.updatedAt.toISOString(),
  })

  // ── 3. Envoyer à Make ────────────────────────────────────
  const make = await sendValidationToMake(payload)

  if (make.success) {
    await prisma.inscription
      .update({
        where: { reference },
        data:  { makeNotified: true, makeNotifiedAt: new Date() },
      })
      .catch((err) => {
        logger.server.error('inscription.service.makeFlag', err)
      })
  } else {
    logger.warn('Confirmation non notifiee a Make — statut conserve', {
      reference,
      error: make.error,
    })
  }

  return {
    reference,
    statut:        'CONFIRMEE',
    dejaConfirmee: false,
    make: {
      success: make.success,
      error:   make.error,
    },
  }
}

/**
 * Renvoie l'email de confirmation d'une inscription déjà validée.
 *
 * Utile quand Make n'était pas configuré lors de la validation initiale :
 * le statut CONFIRMEE reste en base, seul l'envoi est réessayé.
 */
export async function renvoyerConfirmation(
  reference: string
): Promise<ValidationInscriptionResult> {
  const inscription = await prisma.inscription.findUnique({
    where:   { reference },
    include: { formation: true, participant: true },
  })

  if (!inscription) {
    throw new InscriptionNotFoundError(reference)
  }

  if (inscription.statut !== 'CONFIRMEE') {
    logger.warn('Renvoi ignore — inscription pas encore confirmee', { reference })
    return {
      reference,
      statut:        'CONFIRMEE',
      dejaConfirmee: false,
      make:          { success: false, error: 'Inscription non confirmée.' },
    }
  }

  return validerInscription(reference, { force: true })
}

// ── Suppression d'une inscription et du participant (espace admin) ──

export interface SuppressionInscriptionResult {
  reference: string
  participantId: string
  nom: string
  prenom: string
}

/**
 * Supprime définitivement une inscription ET le participant associé
 * de la base de données.
 *
 * Le schéma Prisma applique `onDelete: Cascade` sur la relation
 * Inscription → Participant : supprimer le participant entraîne donc
 * aussi la suppression de toutes ses inscriptions (dont celle visée).
 * On supprime l'inscription explicitement d'abord pour renvoyer un
 * résultat explicite, puis le participant pour ne laisser aucune
 * donnée de la personne en base.
 */
export async function supprimerInscription(
  reference: string
): Promise<SuppressionInscriptionResult> {
  const inscription = await prisma.inscription.findUnique({
    where:   { reference },
    include: { participant: true },
  })

  if (!inscription) {
    throw new InscriptionNotFoundError(reference)
  }

  const participantId = inscription.participantId
  const { nom, prenom } = inscription.participant

  await prisma.$transaction([
    prisma.inscription.delete({ where: { reference } }),
    prisma.participant.delete({ where: { id: participantId } }),
  ])

  logger.info('Inscription et participant supprimés', { reference, participantId })

  return { reference, participantId, nom, prenom }
}

// ── Lecture des inscriptions (espace admin) ───────────────────

export interface InscriptionListItem {
  id: string
  reference: string
  statut: string
  motivation: string
  createdAt: string
  makeNotified: boolean
  participant: {
    nom: string
    prenom: string
    email: string
    telephone: string
    fonction: string
    entreprise: string | null
    niveauIA: string
  }
  formation: {
    titre: string
    slug: string
    date: string
    heureDebut: string
    heureFin: string
    lieu: unknown
    prix: number
    prixAffiche: string
  }
}

export interface ListInscriptionsResult {
  data: InscriptionListItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPrevPage: boolean
  }
}

/**
 * Liste les inscriptions pour l'espace d'administration.
 *
 * Alimente /admin/inscriptions et /admin/participants : sans cette
 * route, les pages admin restaient sur `data/admin.ts`, un jeu de
 * données de démonstration.
 */
export async function listInscriptions(params: {
  page?: number
  limit?: number
  search?: string
  statut?: 'EN_ATTENTE' | 'CONFIRMEE' | 'ANNULEE'
  formation?: string
}): Promise<ListInscriptionsResult> {
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(100, Math.max(1, params.limit ?? 50))
  const skip = (page - 1) * limit

  const where: Record<string, unknown> = {}

  if (params.statut) where.statut = params.statut

  if (params.formation) {
    where.formation = { slug: params.formation }
  }

  if (params.search) {
    const term = params.search
    where.OR = [
      { reference: { contains: term, mode: 'insensitive' } },
      { participant: { nom: { contains: term, mode: 'insensitive' } } },
      { participant: { prenom: { contains: term, mode: 'insensitive' } } },
      { participant: { email: { contains: term, mode: 'insensitive' } } },
    ]
  }

  const [total, inscriptions] = await Promise.all([
    prisma.inscription.count({ where }),
    prisma.inscription.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { participant: true, formation: true },
    }),
  ])

  const totalPages = Math.ceil(total / limit)

  return {
    data: inscriptions.map((i) => ({
      id:         i.id,
      reference:  i.reference,
      statut:     i.statut,
      motivation: i.motivation,
      createdAt:  i.createdAt.toISOString(),
      makeNotified: i.makeNotified,
      participant: {
        nom:        i.participant.nom,
        prenom:     i.participant.prenom,
        email:      i.participant.email,
        telephone:  i.participant.telephone,
        fonction:   i.participant.fonction,
        entreprise: i.participant.entreprise,
        niveauIA:   i.participant.niveauIA,
      },
      formation: {
        titre:       i.formation.titre,
        slug:        i.formation.slug,
        date:        i.formation.date,
        heureDebut:  i.formation.heureDebut,
        heureFin:    i.formation.heureFin,
        lieu:        i.formation.lieu,
        prix:        i.formation.prix,
        prixAffiche: i.formation.prixAffiche,
      },
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  }
}
