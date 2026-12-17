// ============================================================
// CLUB AI ULBu — Types et helpers de l'espace administration
// ============================================================
// Ce fichier ne contient PLUS de jeu de démonstration. Toutes les
// statistiques sont calculées à partir des inscriptions réelles
// renvoyées par l'API (base Neon), via `calculerStats()` / `getInscriptions()`.
// ============================================================

import { FORMATIONS } from '@/data/formations'

export type StatutInscription = 'CONFIRMEE' | 'EN_ATTENTE' | 'ANNULEE'
export type NiveauIA = 'Débutant' | 'Intermédiaire' | 'Avancé'

export interface AdminInscription {
  id: string
  reference: string
  nom: string
  prenom: string
  email: string
  telephone: string
  formationSlug: string
  formation: string
  niveau: NiveauIA
  statut: StatutInscription
  /** ISO — date d'inscription */
  date: string
  montant: number
}

export interface AdminMessage {
  id: string
  auteur: string
  email: string
  sujet: string
  extrait: string
  date: string
  lu: boolean
}

export interface TeamMember {
  id: string
  nom: string
  email: string
  role: 'Administrateur' | 'Formateur' | 'Support'
  actif: boolean
  initiales: string
}

// ------------------------------------------------------------
// FORMATIONS (source unique du site)
// ------------------------------------------------------------

export const FORMATION_OPTIONS = FORMATIONS.map((f) => ({
  slug: f.slug,
  titre: f.titreCourt,
}))

/** Aucune donnée de démonstration : les listes sont fournies par l'API. */
export const INSCRIPTIONS: AdminInscription[] = []
export const MESSAGES: AdminMessage[] = []
export const TEAM: TeamMember[] = []

// ------------------------------------------------------------
// STATISTIQUES — dérivées des inscriptions réelles
// ------------------------------------------------------------

/** Capacité d'accueil par formation (places ouvertes, configuration métier). */
export const CAPACITES: Record<string, number> = {
  'maitriser-chatgpt-gemini-claude':      20,
  'automatiser-son-travail-n8n-make':     20,
  'ia-pour-entrepreneurs-professionnels': 16,
  'dev-applications-web-ia':              14,
}

export interface FormationStat {
  slug: string
  titre: string
  categorie: string
  inscrits: number
  capacite: number
  remplissage: number
  revenus: number
}

export interface AdminStats {
  kpi: {
    total: number
    confirmees: number
    enAttente: number
    annulees: number
    revenus: number
    tauxConfirmation: number
    placesRestantes: number
  }
  formations: FormationStat[]
  parJour: { date: string; label: string; total: number }[]
  totalInscritsActifs: number
  totalPlaces: number
}

/**
 * Calcule tous les indicateurs de l'administration à partir des
 * inscriptions réelles. Aucune valeur n'est inventée : avec 2
 * inscriptions en base, le tableau de bord affiche 2 inscriptions.
 */
export function calculerStats(rows: AdminInscription[]): AdminStats {
  const formations: FormationStat[] = FORMATIONS.map((f) => {
    const inscrits = rows.filter(
      (i) => i.formationSlug === f.slug && i.statut !== 'ANNULEE'
    ).length
    const capacite = CAPACITES[f.slug] ?? 20

    return {
      slug: f.slug,
      titre: f.titreCourt,
      categorie: f.categorie,
      inscrits,
      capacite,
      remplissage: Math.round((inscrits / capacite) * 100),
      revenus: inscrits * 200000,
    }
  })

  const total = rows.length
  const confirmees = rows.filter((i) => i.statut === 'CONFIRMEE').length
  const enAttente = rows.filter((i) => i.statut === 'EN_ATTENTE').length
  const annulees = rows.filter((i) => i.statut === 'ANNULEE').length
  const revenus = rows
    .filter((i) => i.statut === 'CONFIRMEE')
    .reduce((sum, i) => sum + i.montant, 0)
  const totalInscritsActifs = formations.reduce((s, f) => s + f.inscrits, 0)
  const totalPlaces = formations.reduce((s, f) => s + f.capacite, 0)

  // Histogramme : 12 derniers jours calendaires, ancrés sur aujourd'hui.
  const aujourdHui = new Date()
  const jours: { date: string; label: string; total: number }[] = []
  for (let decalage = 11; decalage >= 0; decalage--) {
    const d = new Date(aujourdHui)
    d.setDate(d.getDate() - decalage)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    jours.push({
      date: iso,
      label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
      total: rows.filter((i) => i.date.slice(0, 10) === iso).length,
    })
  }

  return {
    kpi: {
      total,
      confirmees,
      enAttente,
      annulees,
      revenus,
      tauxConfirmation: Math.round((confirmees / Math.max(total, 1)) * 100),
      placesRestantes: formations.reduce((s, f) => s + (f.capacite - f.inscrits), 0),
    },
    formations,
    parJour: jours,
    totalInscritsActifs,
    totalPlaces,
  }
}

// ------------------------------------------------------------
// NEWSLETTER
// ------------------------------------------------------------

export interface Newsletter {
  id: string
  objet: string
  apercu: string
  date: string
  destinataires: number
  ouverture: number
  clics: number
  statut: 'ENVOYEE' | 'BROUILLON'
}

/** Aucune campagne préchargée : l'historique est construit par l'utilisateur. */
export const NEWSLETTERS: Newsletter[] = []

export type AudienceId = 'TOUS' | 'CONFIRMES' | 'ATTENTE' | 'FORMATION'

export const AUDIENCE_LABEL: Record<AudienceId, string> = {
  TOUS:      'Tous les inscrits',
  CONFIRMES: 'Participants confirmés',
  ATTENTE:   'Inscriptions en attente',
  FORMATION: 'Une formation précise',
}

export function destinataires(
  rows: AdminInscription[],
  audience: AudienceId,
  formationSlug?: string
): AdminInscription[] {
  switch (audience) {
    case 'CONFIRMES':
      return rows.filter((i) => i.statut === 'CONFIRMEE')
    case 'ATTENTE':
      return rows.filter((i) => i.statut === 'EN_ATTENTE')
    case 'FORMATION':
      return rows.filter((i) => i.formationSlug === formationSlug)
    default:
      return rows
  }
}

// ------------------------------------------------------------
// HELPERS D'AFFICHAGE
// ------------------------------------------------------------

export const STATUT_META: Record<
  StatutInscription,
  { label: string; couleur: string; fond: string; point: string }
> = {
  CONFIRMEE: {
    label: 'Confirmée',
    couleur: '#0f7a52',
    fond: 'rgba(15,122,82,.1)',
    point: '#0f7a52',
  },
  EN_ATTENTE: {
    label: 'En attente',
    couleur: '#b3761a',
    fond: 'rgba(179,118,26,.12)',
    point: '#d99a2b',
  },
  ANNULEE: {
    label: 'Annulée',
    couleur: '#a13a2f',
    fond: 'rgba(161,58,47,.1)',
    point: '#a13a2f',
  },
}

const MOIS_COURTS = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.',
]

export function formatDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`)
  return `${String(d.getDate()).padStart(2, '0')} ${MOIS_COURTS[d.getMonth()]} ${d.getFullYear()}`
}

export function formatFBU(montant: number): string {
  return `${montant.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FBU`
}

export function formatHeure(iso: string): string {
  const d = new Date(iso)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${String(d.getDate()).padStart(2, '0')} ${MOIS_COURTS[d.getMonth()]} · ${hh}h${mm}`
}
