import type { ReactNode } from 'react'

export default function July({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="month-scene" aria-hidden="true" />
      <div className="month-scene-ground" aria-hidden="true">
        <svg className="month-ground" viewBox="0 0 1400 80" preserveAspectRatio="xMidYMax slice">
          <defs>
            <g id="month-jul0">
              <path d="M-12 4C-14 -12 14 -12 12 4Z" fill="var(--color-rose-soft)" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M-5 3V-6M0 3V-8M5 3V-6" fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          </defs>
          <g className="month-sea">
            <path d="M-200 36q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0q25 -16 50 0t50 0V100H-200Z" fill="#2c8c98" stroke="var(--color-ink)" strokeWidth="0" />
          </g>
          <g transform="translate(420 50)">
            <g className="month-jump" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <path d="M-20 0Q0 -17 20 0Q0 17 -20 0ZM-20 0L-34 -10V10Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="9" cy="-2" r="2.5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
            </g>
          </g>
          <g transform="translate(1010 50)">
            <g className="month-jump month-late" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <path d="M-20 0Q0 -17 20 0Q0 17 -20 0ZM-20 0L-34 -10V10Z" fill="#f08a7a" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="9" cy="-2" r="2.5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
            </g>
          </g>
          <g className="month-sea-back">
            <path d="M-200 48q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0q25 -15 50 0t50 0V100H-200Z" fill="#5fb3bd" stroke="var(--color-ink)" strokeWidth="0" />
          </g>
          <g className="month-sea month-fast">
            <path d="M-200 60q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0q25 -13 50 0t50 0V100H-200Z" fill="#d7eef0" stroke="var(--color-ink)" strokeWidth="0" />
          </g>
          <path d="M-20 100L-20 68L0 69L20 70L40 72L60 73L80 74L100 75L120 76L140 77L160 77L180 77L200 77L220 76L240 76L260 75L280 74L300 72L320 71L340 70L360 68L380 67L400 66L420 64L440 63L460 62L480 62L500 61L520 61L540 61L560 61L580 62L600 63L620 64L640 65L660 66L680 68L700 69L720 70L740 72L760 73L780 74L800 75L820 76L840 77L860 77L880 77L900 77L920 76L940 76L960 75L980 74L1000 72L1020 71L1040 70L1060 68L1080 67L1100 66L1120 64L1140 63L1160 62L1180 62L1200 61L1220 61L1240 61L1260 61L1280 62L1300 63L1320 64L1340 65L1360 66L1380 68L1400 69L1420 70L1440 72L1440 100Z" fill="var(--color-card)" />
        </svg>
      </div>
      <div className="month-band relative">
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <path d="M108 150L92 60" fill="none" stroke="var(--color-paper)" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M34 78C40 30 104 12 146 46C120 40 104 50 96 62C80 52 54 58 34 78Z" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M66 60C76 34 92 28 100 26C108 36 104 50 96 62C84 54 74 56 66 60Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M10 156C50 132 150 132 192 156Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </div>
        {children}
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <g className="month-rock month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
              <path d="M58 104H146L130 128H74Z" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M100 104V30" fill="none" stroke="var(--color-paper)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M106 34L146 94H106Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M94 48L62 94H94Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <path d="M10 138q15 -14 30 0t30 0t30 0t30 0t30 0t30 0V166H10Z" fill="#5fb3bd" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    </>
  )
}
