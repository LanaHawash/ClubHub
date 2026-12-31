import type { ReactNode } from 'react'

export default function May({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="month-scene" aria-hidden="true">
        <svg className="month-mover month-flying" viewBox="-30 -34 60 60" style={{ top: '52%', width: '34px' }}>
          <g>
            <ellipse cx="0" cy="0" rx="17" ry="12" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3.5" />
            <path d="M-5 -11V11M5 -11V11" fill="none" stroke="var(--color-ink)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
            <g className="month-flap">
              <ellipse cx="-4" cy="-17" rx="9" ry="7" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />
              <ellipse cx="8" cy="-16" rx="8" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
          </g>
        </svg>
      </div>
      <div className="month-scene-ground" aria-hidden="true">
        <svg className="month-ground" viewBox="0 0 1400 80" preserveAspectRatio="xMidYMax slice">
          <defs>
            <g id="month-may0">
              <g transform="translate(0 0) rotate(0)">
                <path d="M0 0V-104" fill="none" stroke="#7a4a2a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C-4 -66 -18 -68 -18 -74C-18 -60 -8 -50 0 -52Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C4 -66 18 -68 18 -74C18 -60 8 -50 0 -52Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C-4 -79 -18 -81 -18 -87C-18 -73 -8 -63 0 -65Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C4 -79 18 -81 18 -87C18 -73 8 -63 0 -65Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C-4 -92 -18 -94 -18 -100C-18 -86 -8 -76 0 -78Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C4 -92 18 -94 18 -100C18 -86 8 -76 0 -78Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C-4 -105 -18 -107 -18 -113C-18 -99 -8 -89 0 -91Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C4 -105 18 -107 18 -113C18 -99 8 -89 0 -91Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -104C-8 -114 -4 -124 0 -130C4 -124 8 -114 0 -104Z" fill="#f0c24a" stroke="#5c3d06" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
          </defs>
          <path d="M-20 100L-20 49L0 48L20 47L40 46L60 45L80 44L100 42L120 41L140 39L160 37L180 36L200 35L220 33L240 32L260 32L280 31L300 31L320 31L340 32L360 32L380 33L400 34L420 36L440 37L460 39L480 40L500 42L520 43L540 45L560 46L580 47L600 48L620 49L640 49L660 49L680 49L700 48L720 47L740 46L760 45L780 44L800 42L820 41L840 39L860 37L880 36L900 35L920 33L940 32L960 32L980 31L1000 31L1020 31L1040 32L1060 32L1080 33L1100 34L1120 36L1140 37L1160 39L1180 40L1200 42L1220 43L1240 45L1260 46L1280 47L1300 48L1320 49L1340 49L1360 49L1380 49L1400 48L1420 47L1440 46L1440 100Z" fill="#b98a22" />
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(6 64) rotate(2) scale(0.4)" />
            <use href="#month-may0" transform="translate(52 62) rotate(3) scale(0.4)" />
            <use href="#month-may0" transform="translate(98 58) rotate(7) scale(0.4)" />
            <use href="#month-may0" transform="translate(144 55) rotate(-3) scale(0.4)" />
            <use href="#month-may0" transform="translate(190 51) rotate(7) scale(0.4)" />
            <use href="#month-may0" transform="translate(236 49) rotate(3) scale(0.4)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(286 47) rotate(8) scale(0.4)" />
            <use href="#month-may0" transform="translate(332 47) rotate(-6) scale(0.4)" />
            <use href="#month-may0" transform="translate(378 49) scale(0.4)" />
            <use href="#month-may0" transform="translate(424 52) rotate(-8) scale(0.4)" />
            <use href="#month-may0" transform="translate(470 55) rotate(4) scale(0.4)" />
            <use href="#month-may0" transform="translate(516 59) rotate(2) scale(0.4)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(566 62) rotate(4) scale(0.4)" />
            <use href="#month-may0" transform="translate(612 64) rotate(-8) scale(0.4)" />
            <use href="#month-may0" transform="translate(658 65) scale(0.4)" />
            <use href="#month-may0" transform="translate(704 64) rotate(-6) scale(0.4)" />
            <use href="#month-may0" transform="translate(750 62) rotate(8) scale(0.4)" />
            <use href="#month-may0" transform="translate(796 58) rotate(8) scale(0.4)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(846 54) rotate(7) scale(0.4)" />
            <use href="#month-may0" transform="translate(892 51) rotate(-3) scale(0.4)" />
            <use href="#month-may0" transform="translate(938 48) rotate(7) scale(0.4)" />
            <use href="#month-may0" transform="translate(984 47) rotate(3) scale(0.4)" />
            <use href="#month-may0" transform="translate(1030 47) rotate(2) scale(0.4)" />
            <use href="#month-may0" transform="translate(1076 49) rotate(4) scale(0.4)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(1126 52) scale(0.4)" />
            <use href="#month-may0" transform="translate(1172 56) rotate(-8) scale(0.4)" />
            <use href="#month-may0" transform="translate(1218 59) rotate(4) scale(0.4)" />
            <use href="#month-may0" transform="translate(1264 62) rotate(2) scale(0.4)" />
            <use href="#month-may0" transform="translate(1310 64) rotate(3) scale(0.4)" />
            <use href="#month-may0" transform="translate(1356 65) rotate(7) scale(0.4)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(28 73) rotate(4) scale(0.5)" />
            <use href="#month-may0" transform="translate(74 70) rotate(2) scale(0.5)" />
            <use href="#month-may0" transform="translate(120 67) rotate(3) scale(0.5)" />
            <use href="#month-may0" transform="translate(166 63) rotate(7) scale(0.5)" />
            <use href="#month-may0" transform="translate(212 60) rotate(-3) scale(0.5)" />
            <use href="#month-may0" transform="translate(258 58) rotate(7) scale(0.5)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(308 57) rotate(8) scale(0.5)" />
            <use href="#month-may0" transform="translate(354 58) rotate(8) scale(0.5)" />
            <use href="#month-may0" transform="translate(400 60) rotate(-6) scale(0.5)" />
            <use href="#month-may0" transform="translate(446 64) scale(0.5)" />
            <use href="#month-may0" transform="translate(492 67) rotate(-8) scale(0.5)" />
            <use href="#month-may0" transform="translate(538 71) rotate(4) scale(0.5)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(588 74) rotate(2) scale(0.5)" />
            <use href="#month-may0" transform="translate(634 75) rotate(4) scale(0.5)" />
            <use href="#month-may0" transform="translate(680 75) rotate(-8) scale(0.5)" />
            <use href="#month-may0" transform="translate(726 73) scale(0.5)" />
            <use href="#month-may0" transform="translate(772 70) rotate(-6) scale(0.5)" />
            <use href="#month-may0" transform="translate(818 67) rotate(8) scale(0.5)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(868 63) rotate(3) scale(0.5)" />
            <use href="#month-may0" transform="translate(914 60) rotate(7) scale(0.5)" />
            <use href="#month-may0" transform="translate(960 58) rotate(-3) scale(0.5)" />
            <use href="#month-may0" transform="translate(1006 57) rotate(7) scale(0.5)" />
            <use href="#month-may0" transform="translate(1052 58) rotate(3) scale(0.5)" />
            <use href="#month-may0" transform="translate(1098 60) rotate(2) scale(0.5)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-may0" transform="translate(1148 64) rotate(-6) scale(0.5)" />
            <use href="#month-may0" transform="translate(1194 67) scale(0.5)" />
            <use href="#month-may0" transform="translate(1240 71) rotate(-8) scale(0.5)" />
            <use href="#month-may0" transform="translate(1286 73) rotate(4) scale(0.5)" />
            <use href="#month-may0" transform="translate(1332 75) rotate(2) scale(0.5)" />
            <use href="#month-may0" transform="translate(1378 75) rotate(3) scale(0.5)" />
          </g>
          <path d="M-20 100L-20 75L0 74L20 73L40 72L60 71L80 70L100 68L120 67L140 65L160 63L180 62L200 61L220 59L240 58L260 58L280 57L300 57L320 57L340 58L360 58L380 59L400 60L420 62L440 63L460 65L480 66L500 68L520 69L540 71L560 72L580 73L600 74L620 75L640 75L660 75L680 75L700 74L720 73L740 72L760 71L780 70L800 68L820 67L840 65L860 63L880 62L900 61L920 59L940 58L960 58L980 57L1000 57L1020 57L1040 58L1060 58L1080 59L1100 60L1120 62L1140 63L1160 65L1180 66L1200 68L1220 69L1240 71L1260 72L1280 73L1300 74L1320 75L1340 75L1360 75L1380 75L1400 74L1420 73L1440 72L1440 100Z" fill="var(--color-card)" />
        </svg>
      </div>
      <div className="month-band relative">
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
              <g transform="translate(100 156) rotate(0)">
                <path d="M0 0V-104" fill="none" stroke="#d6a878" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C-4 -66 -18 -68 -18 -74C-18 -60 -8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C4 -66 18 -68 18 -74C18 -60 8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C-4 -79 -18 -81 -18 -87C-18 -73 -8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C4 -79 18 -81 18 -87C18 -73 8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C-4 -92 -18 -94 -18 -100C-18 -86 -8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C4 -92 18 -94 18 -100C18 -86 8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C-4 -105 -18 -107 -18 -113C-18 -99 -8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C4 -105 18 -107 18 -113C18 -99 8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -104C-8 -114 -4 -124 0 -130C4 -124 8 -114 0 -104Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              </g>
              <g transform="translate(66 156) rotate(-14)">
                <path d="M0 0V-104" fill="none" stroke="#d6a878" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C-4 -66 -18 -68 -18 -74C-18 -60 -8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C4 -66 18 -68 18 -74C18 -60 8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C-4 -79 -18 -81 -18 -87C-18 -73 -8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C4 -79 18 -81 18 -87C18 -73 8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C-4 -92 -18 -94 -18 -100C-18 -86 -8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C4 -92 18 -94 18 -100C18 -86 8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C-4 -105 -18 -107 -18 -113C-18 -99 -8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C4 -105 18 -107 18 -113C18 -99 8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -104C-8 -114 -4 -124 0 -130C4 -124 8 -114 0 -104Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              </g>
              <g transform="translate(136 156) rotate(14)">
                <path d="M0 0V-104" fill="none" stroke="#d6a878" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C-4 -66 -18 -68 -18 -74C-18 -60 -8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -52C4 -66 18 -68 18 -74C18 -60 8 -50 0 -52Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C-4 -79 -18 -81 -18 -87C-18 -73 -8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -65C4 -79 18 -81 18 -87C18 -73 8 -63 0 -65Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C-4 -92 -18 -94 -18 -100C-18 -86 -8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -78C4 -92 18 -94 18 -100C18 -86 8 -76 0 -78Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C-4 -105 -18 -107 -18 -113C-18 -99 -8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -91C4 -105 18 -107 18 -113C18 -99 8 -89 0 -91Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                <path d="M0 -104C-8 -114 -4 -124 0 -130C4 -124 8 -114 0 -104Z" fill="#e8b93c" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
            <path d="M30 156H172" fill="none" stroke="var(--color-paper)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </div>
        {children}
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <g transform="translate(108 82)">
              <g className="month-sun" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                <g>
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(0)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(45)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(90)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(135)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(180)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(225)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(270)" />
                  <path d="M0 -46V-58" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(315)" />
                </g>
              </g>
            </g>
            <circle cx="108" cy="82" r="38" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
            <g className="month-float" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <g transform="translate(40 140)">
                <ellipse cx="0" cy="0" rx="17" ry="12" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3.5" />
                <path d="M-5 -11V11M5 -11V11" fill="none" stroke="var(--color-paper)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
                <ellipse cx="-4" cy="-17" rx="9" ry="7" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />
                <ellipse cx="8" cy="-16" rx="8" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />
              </g>
            </g>
          </svg>
        </div>
      </div>
    </>
  )
}
