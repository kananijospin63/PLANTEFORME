'use client'

// ============================================================
// /admin/participants — répertoire des participants
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import { Search, Mail, Phone, ChevronDown, Trash2 } from 'lucide-react'
import {
  STATUT_META,
  formatDate,
  type AdminInscription,
  type NiveauIA,
} from '@/data/admin'
import { getInscriptions, supprimerInscription } from '@/services/api'

const CARD: React.CSSProperties = {
  background: '#fff',
  border: '1px solid rgba(26,16,13,.08)',
  borderRadius: 16,
  boxShadow: '0 1px 2px rgba(26,16,13,.04)',
}

const NIVEAUX: NiveauIA[] = ['Débutant', 'Intermédiaire', 'Avancé']

const NIVEAU_COULEUR: Record<NiveauIA, { bg: string; color: string }> = {
  'Débutant':      { bg: 'rgba(15,122,82,.09)',  color: '#0f7a52' },
  'Intermédiaire': { bg: 'rgba(179,118,26,.12)', color: '#b3761a' },
  'Avancé':        { bg: 'rgba(76,95,213,.09)',  color: '#4c5fd5' },
}

export default function AdminParticipantsPage() {
  const [rows, setRows] = useState<AdminInscription[]>([])
  const [recherche, setRecherche] = useState('')
  const [niveau, setNiveau] = useState<'TOUS' | NiveauIA>('TOUS')
  const [suppressionEnCours, setSuppressionEnCours] = useState<string | null>(null)
  const [retour, setRetour] = useState<{ type: 'ok' | 'erreur'; texte: string } | null>(null)

  /** Supprime définitivement l'inscription et le participant de la base Neon. */
  async function supprimerParticipant(p: AdminInscription) {
    if (suppressionEnCours) return
    const nomComplet = `${p.prenom} ${p.nom}`
    const confirme = window.confirm(
      `Supprimer définitivement ${nomComplet} (${p.reference}) ?\n\n` +
      "L'inscription ET le participant seront supprimés de la base de données. Cette action est irréversible."
    )
    if (!confirme) return

    setSuppressionEnCours(p.reference)
    setRetour(null)

    const res = await supprimerInscription(p.reference)

    if (!res.success) {
      setRetour({ type: 'erreur', texte: res.error ?? 'La suppression a échoué.' })
    } else {
      setRows((prev) => prev.filter((r) => r.id !== p.id))
      setRetour({
        type: 'ok',
        texte: `${nomComplet} (${p.reference}) a été supprimé(e) de la base de données.`,
      })
    }
    setSuppressionEnCours(null)
  }

  // Participants réels, via l'API (auparavant `INSCRIPTIONS`, un jeu
  // de démonstration de data/admin.ts).
  useEffect(() => {
    let annule = false

    getInscriptions().then((res) => {
      if (annule) return
      if (res.success && res.data) setRows(res.data)
    })

    return () => {
      annule = true
    }
  }, [])

  const participants = useMemo(() => {
    const q = recherche.trim().toLowerCase()

    return rows.filter((p) => {
      const matchQ =
        !q ||
        `${p.prenom} ${p.nom}`.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      const matchNiveau = niveau === 'TOUS' || p.niveau === niveau
      return matchQ && matchNiveau
    })
  }, [rows, recherche, niveau])

  const repartition = NIVEAUX.map((n) => ({
    niveau: n,
    total: rows.filter((p) => p.niveau === n).length,
  }))

  return (
    <div className="flex flex-col gap-4">
      {/* Retour de suppression */}
      {retour && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2.5 px-4 py-3 rounded-xl text-[12.5px]"
          style={{
            background: retour.type === 'ok' ? 'rgba(15,122,82,.07)' : 'rgba(161,58,47,.07)',
            border: `1px solid ${retour.type === 'ok' ? 'rgba(15,122,82,.2)' : 'rgba(161,58,47,.2)'}`,
            color: retour.type === 'ok' ? '#0f7a52' : '#a13a2f',
          }}
        >
          <span className="font-semibold shrink-0">
            {retour.type === 'ok' ? 'Supprimé' : 'Attention'}
          </span>
          <span className="flex-1 leading-relaxed">{retour.texte}</span>
          <button
            type="button"
            onClick={() => setRetour(null)}
            className="shrink-0 opacity-60 hover:opacity-100 transition-opacity"
            aria-label="Masquer le message"
          >
            ×
          </button>
        </div>
      )}

      {/* Répartition par niveau */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {repartition.map((r) => (
          <div key={r.niveau} className="p-5" style={CARD}>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] mb-2" style={{ color: 'rgba(26,16,13,.4)' }}>
              Niveau {r.niveau}
            </p>
            <div className="flex items-baseline gap-2">
              <span style={{ fontFamily: 'var(--font-unbounded)', fontWeight: 700, fontSize: 22, color: '#1a100d' }}>
                {r.total}
              </span>
              <span className="text-[11.5px]" style={{ color: 'rgba(26,16,13,.45)' }}>
                participants
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden mt-3" style={{ background: 'rgba(26,16,13,.07)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.round((r.total / Math.max(1, rows.length)) * 100)}%`,
                  background: NIVEAU_COULEUR[r.niveau].color,
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Recherche */}
      <div className="p-4 flex flex-col sm:flex-row gap-3" style={CARD}>
        <div className="flex items-center gap-2 h-10 px-3.5 rounded-xl flex-1" style={{ background: 'rgba(26,16,13,.04)' }}>
          <Search size={15} style={{ color: 'rgba(26,16,13,.35)' }} aria-hidden="true" />
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un participant…"
            aria-label="Rechercher un participant"
            className="flex-1 bg-transparent outline-none text-[12.5px] placeholder:text-[#9a8d82]"
            style={{ color: '#1a100d' }}
          />
        </div>

        <div className="relative shrink-0">
          <select
            value={niveau}
            onChange={(e) => setNiveau(e.target.value as 'TOUS' | NiveauIA)}
            aria-label="Filtrer par niveau"
            className="h-10 pl-3.5 pr-8 rounded-xl text-[12.5px] outline-none appearance-none cursor-pointer w-full sm:w-[190px]"
            style={{ background: 'rgba(26,16,13,.04)', color: '#1a100d', border: 'none' }}
          >
            <option value="TOUS">Tous les niveaux</option>
            {NIVEAUX.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <ChevronDown
            size={13}
            className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'rgba(26,16,13,.35)' }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Grille de participants */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {participants.map((p) => {
          const meta = STATUT_META[p.statut]
          const niveauMeta = NIVEAU_COULEUR[p.niveau]

          return (
            <article key={p.id} className="p-5 flex flex-col" style={CARD}>
              <div className="flex items-start gap-3 mb-4">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-[12px] font-bold shrink-0"
                  style={{ background: 'linear-gradient(135deg,var(--gold),var(--copper))', color: '#1a100d' }}
                  aria-hidden="true"
                >
                  {p.prenom[0]}{p.nom[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold truncate" style={{ color: '#1a100d' }}>
                    {p.prenom} {p.nom}
                  </p>
                  <p className="text-[10.5px] truncate" style={{ color: 'rgba(26,16,13,.45)' }}>
                    {p.reference}
                  </p>
                </div>
                <span
                  className="text-[10px] font-bold px-2 py-1 rounded-md shrink-0"
                  style={{ background: niveauMeta.bg, color: niveauMeta.color }}
                >
                  {p.niveau}
                </span>
              </div>

              <p className="text-[11.5px] mb-3 line-clamp-2" style={{ color: 'rgba(26,16,13,.6)' }}>
                {p.formation}
              </p>

              <div className="flex items-center justify-between gap-2 mt-auto pt-3" style={{ borderTop: '1px solid rgba(26,16,13,.06)' }}>
                <span
                  className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold"
                  style={{ color: meta.couleur }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta.point }} aria-hidden="true" />
                  {meta.label}
                </span>
                <span className="text-[10.5px]" style={{ color: 'rgba(26,16,13,.35)' }}>
                  {formatDate(p.date)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 mt-3">
                <a
                  href={`mailto:${p.email}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-[11px] font-semibold transition-colors hover:bg-black/5"
                  style={{ background: 'rgba(26,16,13,.03)', color: 'rgba(26,16,13,.65)' }}
                >
                  <Mail size={12} aria-hidden="true" />
                  Email
                </a>
                <a
                  href={`https://wa.me/${p.telephone.replace(/[^\d]/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-[11px] font-semibold transition-colors hover:bg-black/5"
                  style={{ background: 'rgba(26,16,13,.03)', color: 'rgba(26,16,13,.65)' }}
                >
                  <Phone size={12} aria-hidden="true" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => supprimerParticipant(p)}
                  disabled={suppressionEnCours === p.reference}
                  title="Supprimer définitivement l'inscription et le participant de la base"
                  aria-label={`Supprimer définitivement ${p.prenom} ${p.nom}`}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors hover:bg-[rgba(161,58,47,.12)] disabled:opacity-40 disabled:cursor-wait"
                  style={{ color: '#a13a2f' }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </article>
          )
        })}
      </div>

      {participants.length === 0 && (
        <div className="px-6 py-14 text-center" style={CARD}>
          <p className="text-[13px] font-semibold" style={{ color: '#1a100d' }}>
            Aucun participant trouvé
          </p>
          <p className="text-[12px] mt-1" style={{ color: 'rgba(26,16,13,.45)' }}>
            Essayez un autre nom ou changez de niveau.
          </p>
        </div>
      )}
    </div>
  )
}
