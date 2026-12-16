'use client'

import { useEffect, useState } from 'react'

const CAPACITE = 10
const DUREE_MS = 1000

/**
 * Petit bandeau animé du hero : le compteur monte rapidement jusqu'à 10
 * pour montrer que chaque formation est limitée à 10 personnes.
 */
export default function LimitedPlacesNotice() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let frame = 0
    const debut = performance.now()

    const animer = (maintenant: number) => {
      const progression = Math.min(1, (maintenant - debut) / DUREE_MS)
      // ease-out cubic : démarrage rapide, arrivée douce sur la valeur finale
      const ease = 1 - Math.pow(1 - progression, 3)
      setCount(Math.round(ease * CAPACITE))
      if (progression < 1) frame = requestAnimationFrame(animer)
    }

    frame = requestAnimationFrame(animer)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      className="limited-places inline-flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-2.5"
      role="status"
      aria-live="polite"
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
      >
        Places limitées
      </span>

      <span
        className="hidden sm:block h-4 w-px shrink-0"
        style={{ background: 'rgba(255,244,232,.18)' }}
        aria-hidden="true"
      />

      <span className="flex items-center gap-1.5 text-sm" style={{ color: '#fff4e8' }}>
        <span
          className="font-black tabular-nums leading-none"
          style={{ fontFamily: 'var(--font-unbounded)', color: 'var(--gold)' }}
        >
          {count}
        </span>
        <span style={{ color: 'rgba(255,244,232,.6)' }}>
          personnes maximum par formation
        </span>
      </span>

      {/* Petites pastilles qui s'allument au rythme du compteur */}
      <span className="hidden md:flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: CAPACITE }, (_, i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 rounded-full transition-all duration-200"
            style={{
              background: i < count ? 'var(--gold)' : 'rgba(255,244,232,.16)',
              transform: i < count ? 'scale(1)' : 'scale(.8)',
            }}
          />
        ))}
      </span>
    </div>
  )
}
