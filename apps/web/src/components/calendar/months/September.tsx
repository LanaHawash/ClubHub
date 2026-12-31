import type { ReactNode } from 'react'

export default function September({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="month-scene" aria-hidden="true">
        <svg className="month-mover month-plane" viewBox="-34 -26 68 52" style={{ top: '30%', width: '44px' }}>
          <path d="M-28 -4L30 -18L4 18L-4 4Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M30 -18L-4 4L-8 18L4 10" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <svg className="month-drift month-falling" viewBox="-20 -20 40 40" style={{ left: '9%', top: '5%', width: '13px', animationDuration: '11.0s', animationDelay: '-0.0s' }}>
          <use href="#month-sep10" transform="translate(0 0)" />
        </svg>
        <svg className="month-drift month-falling" viewBox="-20 -20 40 40" style={{ left: '83%', top: '51%', width: '17px', animationDuration: '13.8s', animationDelay: '-4.6s' }}>
          <use href="#month-sep10" transform="translate(0 0)" />
        </svg>
        <svg className="month-drift month-falling" viewBox="-20 -20 40 40" style={{ left: '20%', top: '74%', width: '15px', animationDuration: '12.4s', animationDelay: '-6.9s' }}>
          <use href="#month-sep11" transform="translate(0 0)" />
        </svg>
        <svg className="month-drift month-falling" viewBox="-20 -20 40 40" style={{ left: '94%', top: '40%', width: '13px', animationDuration: '11.0s', animationDelay: '-11.5s' }}>
          <use href="#month-sep11" transform="translate(0 0)" />
        </svg>
        <svg className="month-drift month-falling" viewBox="-20 -20 40 40" style={{ left: '5%', top: '29%', width: '15px', animationDuration: '12.4s', animationDelay: '-18.4s' }}>
          <use href="#month-sep10" transform="translate(0 0)" />
        </svg>
      </div>
      <div className="month-scene-ground" aria-hidden="true">
        <svg className="month-ground" viewBox="0 0 1400 80" preserveAspectRatio="xMidYMax slice">
          <defs>
            <g id="month-sep0">
              <rect x="-9" y="-40" width="18" height="40" rx="3" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-9 -31H9M-9 -8H9" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g id="month-sep1">
              <rect x="-9" y="-46" width="18" height="46" rx="3" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-9 -37H9M-9 -8H9" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g id="month-sep2">
              <rect x="-9" y="-37" width="18" height="37" rx="3" fill="var(--color-plum)" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-9 -28H9M-9 -8H9" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g id="month-sep3">
              <rect x="-9" y="-42" width="18" height="42" rx="3" fill="#8aa65a" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-9 -33H9M-9 -8H9" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g id="month-sep4">
              <rect x="-6" y="-40" width="12" height="34" rx="2" fill="var(--color-mint)" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-6 -6L0 6L6 -6Z" fill="#f0c39f" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <rect x="-6" y="-47" width="12" height="8" rx="2" fill="var(--color-rose-soft)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <g id="month-sep5">
              <rect x="-6" y="-40" width="12" height="34" rx="2" fill="#c9683c" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-6 -6L0 6L6 -6Z" fill="#f0c39f" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <rect x="-6" y="-47" width="12" height="8" rx="2" fill="var(--color-rose-soft)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <g id="month-sep6">
              <rect x="-26" y="-13" width="52" height="14" rx="3" fill="var(--color-mint)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <g id="month-sep7">
              <rect x="-22" y="-12" width="44" height="13" rx="3" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <g id="month-sep8">
              <path d="M0 -20C-22 -30 -26 0 -8 3Q0 0 8 3C26 0 22 -30 0 -20Z" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M0 -20Q0 -28 5 -31" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              <g transform="translate(5 -28)">
                <g transform="translate(0 0) rotate(0) scale(0.45)">
                  <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="#8aa65a" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
                  <path d="M4 0H34" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                </g>
              </g>
            </g>
            <g id="month-sep9">
              <rect x="-44" y="-10" width="88" height="13" rx="2" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3" />
              <path d="M-34 -10V-5M-24 -10V-3M-14 -10V-5M-4 -10V-3M6 -10V-5M16 -10V-3M26 -10V-5M36 -10V-3" fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g id="month-sep10">
              <g transform="translate(0 0) rotate(0) scale(0.8)">
                <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="#c9683c" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M4 0H34" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
            <g id="month-sep11">
              <g transform="translate(0 0) rotate(0) scale(0.8)">
                <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M4 0H34" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
          </defs>
          <path d="M-20 100L-20 48L0 47L20 47L40 46L60 46L80 45L100 44L120 43L140 42L160 41L180 40L200 39L220 38L240 38L260 37L280 36L300 36L320 36L340 36L360 36L380 37L400 37L420 38L440 38L460 39L480 40L500 41L520 42L540 43L560 44L580 45L600 46L620 46L640 47L660 48L680 48L700 48L720 48L740 48L760 47L780 47L800 46L820 46L840 45L860 44L880 43L900 42L920 41L940 40L960 39L980 38L1000 38L1020 37L1040 36L1060 36L1080 36L1100 36L1120 36L1140 37L1160 37L1180 38L1200 38L1220 39L1240 40L1260 41L1280 42L1300 43L1320 44L1340 45L1360 46L1380 46L1400 47L1420 48L1440 48L1440 100Z" fill="#8a5a34" />
          <path d="M-20 100L-20 57L0 58L20 58L40 59L60 59L80 59L100 59L120 58L140 57L160 56L180 55L200 53L220 51L240 50L260 48L280 47L300 45L320 44L340 43L360 42L380 41L400 41L420 41L440 41L460 42L480 43L500 44L520 45L540 46L560 48L580 49L600 51L620 53L640 54L660 55L680 57L700 58L720 58L740 59L760 59L780 59L800 59L820 58L840 57L860 56L880 55L900 53L920 51L940 50L960 48L980 47L1000 45L1020 44L1040 43L1060 42L1080 41L1100 41L1120 41L1140 41L1160 42L1180 43L1200 44L1220 45L1240 46L1260 48L1280 49L1300 51L1320 53L1340 54L1360 55L1380 57L1400 58L1420 58L1440 59L1440 100Z" fill="#c9683c" />
          <g transform="translate(36 62) scale(0.95)">
            <use href="#month-sep0" transform="translate(0 0)" />
            <use href="#month-sep1" transform="translate(19 0)" />
            <use href="#month-sep2" transform="translate(38 0)" />
            <use href="#month-sep3" transform="translate(60 -1) rotate(12)" />
          </g>
          <use href="#month-sep8" transform="translate(148 60) scale(0.95)" />
          <use href="#month-sep9" transform="translate(260 51) scale(0.95)" />
          <g transform="translate(372 45) scale(0.95)">
            <use href="#month-sep4" transform="translate(-6 -16) rotate(-10) scale(0.8)" />
            <use href="#month-sep5" transform="translate(7 -16) rotate(12) scale(0.8)" />
            <path d="M-15 -26H15L12 3H-15Z" fill="var(--color-plum)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          </g>
          <g transform="translate(484 46) scale(0.95)">
            <use href="#month-sep6" transform="translate(0 0)" />
            <use href="#month-sep7" transform="translate(2 -13)" />
          </g>
          <g transform="translate(596 54) scale(0.95)">
            <use href="#month-sep0" transform="translate(0 0)" />
            <use href="#month-sep1" transform="translate(19 0)" />
            <use href="#month-sep2" transform="translate(38 0)" />
            <use href="#month-sep3" transform="translate(60 -1) rotate(12)" />
          </g>
          <use href="#month-sep8" transform="translate(708 61) scale(0.95)" />
          <use href="#month-sep9" transform="translate(820 61) scale(0.95)" />
          <g transform="translate(932 54) scale(0.95)">
            <use href="#month-sep4" transform="translate(-6 -16) rotate(-10) scale(0.8)" />
            <use href="#month-sep5" transform="translate(7 -16) rotate(12) scale(0.8)" />
            <path d="M-15 -26H15L12 3H-15Z" fill="var(--color-plum)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          </g>
          <g transform="translate(1044 46) scale(0.95)">
            <use href="#month-sep6" transform="translate(0 0)" />
            <use href="#month-sep7" transform="translate(2 -13)" />
          </g>
          <g transform="translate(1156 45) scale(0.95)">
            <use href="#month-sep0" transform="translate(0 0)" />
            <use href="#month-sep1" transform="translate(19 0)" />
            <use href="#month-sep2" transform="translate(38 0)" />
            <use href="#month-sep3" transform="translate(60 -1) rotate(12)" />
          </g>
          <use href="#month-sep8" transform="translate(1268 51) scale(0.95)" />
          <use href="#month-sep9" transform="translate(1380 60) scale(0.95)" />
          <path d="M-20 100L-20 63L-7 67L6 66L19 67L32 69L45 65L58 70L71 69L84 70L97 65L110 68L123 66L136 66L149 66L162 62L175 66L188 64L201 64L214 58L227 61L240 58L253 57L266 58L279 53L292 57L305 55L318 55L331 49L344 53L357 51L370 50L383 51L396 47L409 52L422 51L435 52L448 47L461 52L474 51L487 51L500 54L513 50L526 56L539 56L552 58L565 54L578 59L591 59L604 60L617 62L630 59L643 65L656 65L669 67L682 63L695 67L708 66L721 67L734 69L747 65L760 70L773 69L786 70L799 65L812 68L825 66L838 65L851 66L864 62L877 66L890 64L903 64L916 58L929 61L942 58L955 57L968 58L981 53L994 57L1007 55L1020 55L1033 49L1046 53L1059 50L1072 50L1085 51L1098 47L1111 52L1124 51L1137 52L1150 47L1163 52L1176 51L1189 51L1202 54L1215 50L1228 56L1241 56L1254 58L1267 54L1280 59L1293 59L1306 60L1319 62L1332 59L1345 65L1358 65L1371 67L1384 63L1397 67L1410 66L1423 67L1436 69L1440 100Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="2.5" />
          <circle cx="10" cy="81.98" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="44" cy="82.86" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="78" cy="82.92" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="112" cy="82.16" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="146" cy="80.65" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="180" cy="78.52" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="214" cy="75.97" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="248" cy="73.24" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="282" cy="70.58" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="316" cy="68.24" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="350" cy="66.43" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="384" cy="65.32" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="418" cy="65.01" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="452" cy="65.53" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="486" cy="66.83" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="520" cy="68.8" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="554" cy="71.25" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="588" cy="73.95" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="622" cy="76.66" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="656" cy="79.12" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="690" cy="81.11" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="724" cy="82.44" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="758" cy="82.99" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="792" cy="82.71" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="826" cy="81.62" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="860" cy="79.84" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="894" cy="77.51" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="928" cy="74.85" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="962" cy="72.12" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="996" cy="69.56" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1030" cy="67.42" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1064" cy="65.88" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1098" cy="65.09" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1132" cy="65.12" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1166" cy="65.98" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1200" cy="67.57" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1234" cy="69.76" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1268" cy="72.35" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1302" cy="75.08" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1336" cy="77.72" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="1370" cy="80.01" r="3.2" fill="var(--color-lilac)" stroke="var(--color-ink)" strokeWidth="0" />
        </svg>
      </div>
      <div className="month-band relative">
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <rect x="30.0" y="130" width="140" height="20" rx="4" fill="var(--color-plum)" stroke="var(--color-ink)" strokeWidth="4" />
            <path d="M42.0 130V150M156.0 135V145" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            <rect x="36.0" y="106" width="116" height="20" rx="4" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" />
            <path d="M48.0 106V126M138.0 111V121" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            <rect x="41.0" y="82" width="126" height="20" rx="4" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
            <path d="M53.0 82V102M153.0 87V97" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            <g className="month-float" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <g transform="translate(84 68) rotate(-24) scale(1)">
                <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="#c9683c" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M4 0H34" fill="none" stroke="var(--color-paper)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
          </svg>
        </div>
        {children}
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <path className="month-writing" pathLength={1} d="M22 150Q34 126 48 142T72 138T96 146T112 146" fill="none" stroke="#f8df7c" strokeWidth="5" strokeLinecap="round" />
            <g className="month-pencil">
              <g transform="translate(136 82) rotate(22)">
                <path d="M-14 -62H14V44L0 70L-14 44Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M-14 44H14M0 -62V44" fill="none" stroke="var(--color-paper)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <rect x="-14" y="-80" width="28" height="18" rx="5" fill="var(--color-rose-soft)" stroke="var(--color-ink)" strokeWidth="4" />
                <path d="M-5 60L0 70L5 60Z" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
          </svg>
        </div>
      </div>
    </>
  )
}
