'use client'

import { useEffect, useState } from 'react'

const PHRASE = '10 personnes maximum par formation'
const PAUSE_APRES_ECRITURE = 1700
const PAUSE_APRES_EFFACEMENT = 650
const VITESSE_FRAPPE = 90
const DUREE_EFFACEMENT = 45

/**
 * Bandeau du hero : la phrase s'écrit lettre par lettre puis s'efface,
 * puis recommence — comme quelqu'un qui tape au clavier.
 */
export default function LimitedPlacesNotice() {
  const [visible, setVisible] = useState('')

  useEffect(() => {
    // Respecte le réglage système « réduire les animations »
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(PHRASE)
      return
    }

    let timer: ReturnType<typeof setTimeout>
    let index = 0
    let efface = false

    const etape = () => {
      if (!efface) {
        index += 1
        setVisible(PHRASE.slice(0, index))
        if (index >= PHRASE.length) {
          effacer()
          return
        }
        timer = setTimeout(etape, VITESSE_FRAPPE)
        return
      }

      index -= 1
      setVisible(PHRASE.slice(0, index))
      if (index <= 0) {
        efface = false
        timer = setTimeout(etape, PAUSE_APRES_EFFACEMENT)
        return
      }
      timer = setTimeout(etape, DUREE_EFFACEMENT)
    }

    const effacer = () => {
      efface = true
      timer = setTimeout(etape, PAUSE_APRES_ECRITURE)
    }

    timer = setTimeout(etape, 500)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div
      className="limited-places inline-flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-2.5"
      role="status"
      aria-label={`Places limitées — ${PHRASE}`}
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
        <span
          className="absolute inset-0 rounded-full animate-ping"
          style={{ background: 'var(--gold)', opacity: 0.55 }}
        />
        <span
          className="relative h-2.5 w-2.5 rounded-full"
          style={{ background: 'var(--gold)' }}
        />
      </span>

      <span
        className="text-[10px] font-bold uppercase tracking-[0.18em]"
        style={{ color: 'var(--gold)' }}
        aria-hidden="true"
      >
        Places limitées
      </span>

      <span
        className="hidden sm:block h-4 w-px shrink-0"
        style={{ background: 'rgba(255,244,232,.18)' }}
        aria-hidden="true"
      />

      {/* Texte écrit/effacé : la version invisible garde la largeur stable */}
      <span className="relative inline-flex items-center text-sm" aria-hidden="true">
        <span className="invisible whitespace-nowrap" style={{ color: 'rgba(255,244,232,.6)' }}>
          {PHRASE}
        </span>
        <span
          className="absolute left-0 top-0 whitespace-nowrap"
          style={{ color: 'rgba(255,244,232,.6)' }}
        >
          {visible}
          <span className="typing-caret" style={{ color: 'var(--gold)' }}>|</span>
        </span>
      </span>

      {/* Pastilles décoratives, toutes allumées */}
      <span className="hidden md:flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: 'var(--gold)' }}
          />
        ))}
      </span>
    </div>
  )
}
