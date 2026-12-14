// ============================================================
// services/inscription.service.ts — Service des inscriptions
// ============================================================

import { prisma }                    from '@/lib/prisma'
import { Prisma }                    from '@prisma/client'
import { generateReference }          from '@/lib/reference'
import {
  buildMakePayload,
  buildValidationPayload,
  sendRegistrationToMake,
  sendValidationToMake,
}                                     from '@/lib/make'
import { logger, maskEmail }          from '@/lib/logger'
import { getWhatsappGroup }           from '@/lib/whatsapp-groups'
import { upsertParticipant }          from '@/lib/services/participant.service'
import {
  assertFormationExists,
  FormationNotFoundError,
}                                     from '@/lib/services/formation.service'
import type {
  InscriptionRequest,
  InscriptionCreatedResponse,
}                                     from '@/lib/types/api'
import type { Formation, Participant } from '@prisma/client'

// ── Erreurs métier ────────────────────────────────────────────

/** Nombre de tentatives en cas de collision de référence. */
const REFERENCE_MAX_ATTEMPTS = 5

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

// ── Création avec référence unique ────────────────────────────

type InscriptionWithRelations = Prisma.InscriptionGetPayload<{
  include: { formation: true; participant: true }
}>

/**
 * Crée l'inscription en base en garantissant l'unicité de la référence.
 *
 * `generateReference` compte les inscriptions de l'année : deux
 * soumissions simultanées peuvent calculer le même numéro. Dans ce
 * cas Prisma lève P2002 sur `reference` ; on retente avec la
 * référence suivante au lieu de renvoyer un 500 à l'utilisateur.
 *
 * Toute autre erreur (contrainte participant/formation, base
 * injoignable…) remonte immédiatement à la route API.
 */
async function createInscriptionWithUniqueReference(params: {
  motivation:    string
  participantId: string
  formationId:   string
}): Promise<{ inscription: InscriptionWithRelations; reference: string }> {
  let derniereErreur: unknown = null

  for (let attempt = 0; attempt < REFERENCE_MAX_ATTEMPTS; attempt++) {
    const reference = await generateReference()

    try {
      const inscription = await prisma.inscription.create({
        data: {
          reference,
          motivation:    params.motivation,
          statut:        'EN_ATTENTE',
          participantId: params.participantId,
          formationId:   params.formationId,
        },
        include: { formation: true, participant: true },
      })

      return { inscription, reference }
    } catch (error) {
      derniereErreur = error

      const estCollisionReference =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        String(error.meta?.target ?? '').includes('reference')

      if (!estCollisionReference) throw error

      logger.warn('Collision de référence à la création, nouvel essai', {
        reference,
        attempt: attempt + 1,
      })
    }
  }

  logger.server.error('inscription.service.createReference', derniereErreur)
  throw derniereErreur ?? new Error('Création de l\'inscription impossible.')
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

  // ── 4 & 5. Générer la référence puis créer l'inscription ──
  const lieu = normalizeLieu(formation.lieu)

  const { inscription, reference } = await createInscriptionWithUniqueReference({
    motivation:    data.motivation,
    participantId: participant.id,
    formationId:   formation.id,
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
  reference: string
): Promise<ValidationInscriptionResult> {

  const inscription = await prisma.inscription.findUnique({
    where:   { reference },
    include: { formation: true, participant: true },
  })

  if (!inscription) {
    throw new InscriptionNotFoundError(reference)
  }

  // ── Déjà confirmée : rien à envoyer ──────────────────────
  if (inscription.statut === 'CONFIRMEE') {
    logger.info('Inscription deja confirmee — email non renvoye', { reference })
    return {
      reference,
      statut:        'CONFIRMEE',
      dejaConfirmee: true,
      make:          { success: true },
    }
  }

  // ── 1. Persister la validation ───────────────────────────
  const updated = await prisma.inscription.update({
    where: { reference },
    data:  { statut: 'CONFIRMEE' },
  })

  logger.info('Inscription confirmee', { reference })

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
