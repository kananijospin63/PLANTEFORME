'use client'

import { useEffect, useState } from 'react'

export type StatItem = {
  value: string
  label: string
  description: string
  accent: boolean
  progress: number | null
}

const DUREE_MS = 900

export default function StatsGrid({ stats }: { stats: StatItem[] }) {
  const [animated, setAnimated] = useState<Record<string, number>>({})

  useEffect(() => {
    const cibles = stats.filter(s => s.progress !== null)
    if (cibles.length === 0) return

    let frame = 0
    const debut = performance.now()

    const animer = (maintenant: number) => {
      const progression = Math.min(1, (maintenant - debut) / DUREE_MS)
      // ease-out cubic : les pourcentages grimpent vite puis se stabilisent
      const ease = 1 - Math.pow(1 - progression, 3)

      const prochain: Record<string, number> = {}
      cibles.forEach(s => {
        prochain[s.label] = Math.round((s.progress ?? 0) * ease)
      })
      setAnimated(prochain)

      if (progression < 1) frame = requestAnimationFrame(animer)
    }

    frame = requestAnimationFrame(animer)
    return () => cancelAnimationFrame(frame)
  }, [stats])

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {stats.map((s, i) => {
        const estPourcentage = s.progress !== null
        const valeur = estPourcentage ? animated[s.label] ?? 0 : null

        return (
          <div
            key={s.label}
            className="stat-card rounded-2xl p-6 animate-slide-up"
            style={{
              background:  s.accent ? 'rgba(239,201,140,.22)' : '#ffffff',
              border:      s.accent ? '1px solid rgba(174,88,55,.22)' : '1px solid rgba(26,16,13,.08)',
              animationDelay: `${i * .07}s`,
              cursor: 'default',
              boxShadow: s.accent ? '0 8px 24px rgba(174,88,55,.12)' : '0 1px 2px rgba(26,16,13,.04)',
            }}
          >
            <div className="mb-3">
              <span
                className="font-black tracking-tight leading-none tabular-nums"
                style={{
                  fontFamily: 'var(--font-unbounded)',
                  fontSize:   'clamp(2rem,4vw,3rem)',
                  color:      s.accent ? 'var(--copper)' : '#1a100d',
                }}
                aria-label={estPourcentage ? `${s.progress} % ${s.label}` : `${s.value} ${s.label}`}
              >
                {estPourcentage ? (
                  <span aria-hidden="true">{valeur} %</span>
                ) : (
                  s.value
                )}
              </span>
            </div>

            <p
              className="text-[10px] font-bold tracking-widest uppercase mb-2.5"
              style={{ color: s.accent ? 'rgba(174,88,55,.75)' : 'rgba(26,16,13,.45)' }}
            >
              {s.label}
            </p>

            {/* Barre de progression animée en parallèle du compteur */}
            {estPourcentage && (
              <div className="h-0.5 rounded-full mb-2.5" style={{ background: 'rgba(26,16,13,.08)' }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${valeur ?? 0}%`,
                    background: s.accent
                      ? 'linear-gradient(90deg,var(--gold),var(--copper))'
                      : 'rgba(26,16,13,.25)',
                  }}
                />
              </div>
            )}

            <p className="text-xs leading-relaxed hidden md:block" style={{ color: 'rgba(26,16,13,.5)' }}>
              {s.description}
            </p>
          </div>
        )
      })}
    </div>
  )
}
