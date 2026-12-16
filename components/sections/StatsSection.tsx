// ============================================================
// StatsSection — Espresso / Café Premium
// ============================================================

import SectionTitle from '@/components/ui/SectionTitle'
import StatsGrid from '@/components/sections/StatsGrid'
import { getAllFormations } from '@/data/formations'

const STATS = [
  { value:'20 %', label:'Théorie',      description:"Seulement le minimum nécessaire pour comprendre les concepts fondamentaux.",              accent:false, progress:20   },
  { value:'80 %', label:'Pratique',     description:"La majorité du temps est consacrée à la mise en application directe.",                   accent:true,  progress:80   },
  { value:String(getAllFormations().length), label:'Formations', description:"Des parcours complémentaires adaptés à différents profils et besoins.",     accent:false, progress:null },
  { value:'1',    label:'Projet final', description:"Chaque formation se conclut par un projet concret directement réutilisable.",             accent:false, progress:null },
  { value:'3–4h', label:'Par jour',     description:"Chaque journée dure entre 3 et 4 heures, en matinée ou en après-midi.",                  accent:false, progress:null },
]

export default function StatsSection() {
  return (
    <section className="py-20 md:py-24 overflow-hidden relative" style={{ background:'#f4eee5' }} aria-labelledby="stats-title">
      {/* Aurora flottante */}
      <div
        className="absolute rounded-full pointer-events-none animate-aurora"
        style={{
          width:600, height:400,
          top:'50%', left:'50%',
          transform:'translate(-50%,-50%)',
          background:'radial-gradient(ellipse, rgba(174,88,55,.1) 0%, transparent 70%)',
          filter:'blur(50px)',
        }}
        aria-hidden="true"
      />
      {/* Points */}
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{ backgroundImage:'radial-gradient(circle, rgba(174,88,55,.5) 1px, transparent 1px)', backgroundSize:'36px 36px' }}
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-xl mb-14 md:mb-16">
          <SectionTitle
            eyebrow="L'approche CLUB AI ULBu"
            title="Des chiffres qui reflètent notre philosophie."
            id="stats-title"
          />
        </div>

        <StatsGrid stats={STATS} />

        <p className="mt-8 text-xs text-center" style={{ color:'rgba(26,16,13,.35)' }}>
          Une approche pédagogique conçue pour produire des résultats immédiats.
        </p>
      </div>
    </section>
  )
}
