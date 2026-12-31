import type { ReactNode } from 'react'

export default function March({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="month-scene" aria-hidden="true">
        <svg className="month-mover month-flying" viewBox="-30 -30 60 60" style={{ top: '46%', width: '30px' }}>
          <g>
            <g className="month-flap">
              <path d="M0 0C-20 -24 -28 2 -5 5C-20 16 -9 26 0 9C9 26 20 16 5 5C28 2 20 -24 0 0Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <path d="M0 -5V13" fill="none" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        </svg>
        <svg className="month-mover month-flying month-back" viewBox="-30 -30 60 60" style={{ top: '24%', width: '24px' }}>
          <g>
            <g className="month-flap">
              <path d="M0 0C-20 -24 -28 2 -5 5C-20 16 -9 26 0 9C9 26 20 16 5 5C28 2 20 -24 0 0Z" fill="var(--color-rose-soft)" stroke="var(--color-ink)" strokeWidth="3" />
            </g>
            <path d="M0 -5V13" fill="none" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        </svg>
      </div>
      <div className="month-scene-ground" aria-hidden="true">
        <svg className="month-ground" viewBox="0 0 1400 80" preserveAspectRatio="xMidYMax slice">
          <defs>
            <g id="month-mar0">
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#d8c8f2" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(0)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#d8c8f2" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(72)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#d8c8f2" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(144)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#d8c8f2" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(216)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#d8c8f2" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(288)" />
              <circle cx="0" cy="0" r="3.6" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2" />
            </g>
            <g id="month-mar1">
              <path d="M0 0Q6 21.0 0 42" fill="none" stroke="#5b7a4a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <g transform="translate(0 0) scale(0.72)">
                <circle cx="-9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="5" r="12" fill="#d9505c" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="-1" r="5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              </g>
            </g>
            <g id="month-mar2">
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(0)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(72)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(144)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(216)" />
              <ellipse cx="0" cy="-6" rx="3.6" ry="6" fill="#fff" stroke="var(--color-ink)" strokeWidth="2" transform="rotate(288)" />
              <circle cx="0" cy="0" r="3.6" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2" />
            </g>
          </defs>
          <path d="M-20 100L-20 53L0 52L20 51L40 51L60 49L80 48L100 47L120 45L140 44L160 42L180 41L200 40L220 38L240 37L260 36L280 36L300 35L320 35L340 35L360 35L380 36L400 37L420 37L440 39L460 40L480 41L500 43L520 44L540 46L560 47L580 48L600 50L620 51L640 52L660 52L680 53L700 53L720 53L740 53L760 52L780 51L800 51L820 49L840 48L860 47L880 45L900 44L920 42L940 41L960 40L980 38L1000 37L1020 36L1040 36L1060 35L1080 35L1100 35L1120 35L1140 36L1160 37L1180 37L1200 39L1220 40L1240 41L1260 43L1280 44L1300 46L1320 47L1340 48L1360 50L1380 51L1400 52L1420 52L1440 53L1440 100Z" fill="#7fa071" />
          <path d="M0 54q3 -10 6 -16M9 55q-3 -10 -6 -18M18 56q3 -10 6 -16M27 56q-3 -10 -6 -17M36 57q3 -10 6 -21M45 58q-3 -10 -6 -21M54 59q3 -10 6 -17M63 59q-3 -10 -6 -16M72 60q3 -10 6 -18M81 61q-3 -10 -6 -16M90 61q3 -10 6 -17M99 62q-3 -10 -6 -21M108 62q3 -10 6 -21M117 63q-3 -10 -6 -17M126 63q3 -10 6 -16M135 63q-3 -10 -6 -18M144 64q3 -10 6 -16M153 64q-3 -10 -6 -17M162 64q3 -10 6 -21M171 64q-3 -10 -6 -21M180 64q3 -10 6 -17M189 64q-3 -10 -6 -16M198 64q3 -10 6 -18M207 64q-3 -10 -6 -16M216 63q3 -10 6 -17M225 63q-3 -10 -6 -21M234 63q3 -10 6 -21M243 62q-3 -10 -6 -17M252 62q3 -10 6 -16M261 61q-3 -10 -6 -18M270 61q3 -10 6 -16M279 60q-3 -10 -6 -17M288 59q3 -10 6 -21M297 59q-3 -10 -6 -21M306 58q3 -10 6 -17M315 57q-3 -10 -6 -16M324 56q3 -10 6 -18M333 56q-3 -10 -6 -16M342 55q3 -10 6 -17M351 54q-3 -10 -6 -21M360 53q3 -10 6 -21M369 52q-3 -10 -6 -17M378 52q3 -10 6 -16M387 51q-3 -10 -6 -18M396 50q3 -10 6 -16M405 49q-3 -10 -6 -17M414 49q3 -10 6 -21M423 48q-3 -10 -6 -21M432 47q3 -10 6 -17M441 47q-3 -10 -6 -16M450 46q3 -10 6 -18M459 46q-3 -10 -6 -16M468 45q3 -10 6 -17M477 45q-3 -10 -6 -21M486 45q3 -10 6 -21M495 44q-3 -10 -6 -17M504 44q3 -10 6 -16M513 44q-3 -10 -6 -18M522 44q3 -10 6 -16M531 44q-3 -10 -6 -17M540 44q3 -10 6 -21M549 44q-3 -10 -6 -21M558 44q3 -10 6 -17M567 45q-3 -10 -6 -16M576 45q3 -10 6 -18M585 45q-3 -10 -6 -16M594 46q3 -10 6 -17M603 46q-3 -10 -6 -21M612 47q3 -10 6 -21M621 47q-3 -10 -6 -17M630 48q3 -10 6 -16M639 49q-3 -10 -6 -18M648 50q3 -10 6 -16M657 50q-3 -10 -6 -17M666 51q3 -10 6 -21M675 52q-3 -10 -6 -21M684 53q3 -10 6 -17M693 53q-3 -10 -6 -16M702 54q3 -10 6 -18M711 55q-3 -10 -6 -16M720 56q3 -10 6 -17M729 57q-3 -10 -6 -21M738 57q3 -10 6 -21M747 58q-3 -10 -6 -17M756 59q3 -10 6 -16M765 60q-3 -10 -6 -18M774 60q3 -10 6 -16M783 61q-3 -10 -6 -17M792 61q3 -10 6 -21M801 62q-3 -10 -6 -21M810 62q3 -10 6 -17M819 63q-3 -10 -6 -16M828 63q3 -10 6 -18M837 63q-3 -10 -6 -16M846 64q3 -10 6 -17M855 64q-3 -10 -6 -21M864 64q3 -10 6 -21M873 64q-3 -10 -6 -17M882 64q3 -10 6 -16M891 64q-3 -10 -6 -18M900 64q3 -10 6 -16M909 64q-3 -10 -6 -17M918 63q3 -10 6 -21M927 63q-3 -10 -6 -21M936 63q3 -10 6 -17M945 62q-3 -10 -6 -16M954 62q3 -10 6 -18M963 61q-3 -10 -6 -16M972 60q3 -10 6 -17M981 60q-3 -10 -6 -21M990 59q3 -10 6 -21M999 58q-3 -10 -6 -17M1008 58q3 -10 6 -16M1017 57q-3 -10 -6 -18M1026 56q3 -10 6 -16M1035 55q-3 -10 -6 -17M1044 55q3 -10 6 -21M1053 54q-3 -10 -6 -21M1062 53q3 -10 6 -17M1071 52q-3 -10 -6 -16M1080 51q3 -10 6 -18M1089 51q-3 -10 -6 -16M1098 50q3 -10 6 -17M1107 49q-3 -10 -6 -21M1116 48q3 -10 6 -21M1125 48q-3 -10 -6 -17M1134 47q3 -10 6 -16M1143 47q-3 -10 -6 -18M1152 46q3 -10 6 -16M1161 46q-3 -10 -6 -17M1170 45q3 -10 6 -21M1179 45q-3 -10 -6 -21M1188 45q3 -10 6 -17M1197 44q-3 -10 -6 -16M1206 44q3 -10 6 -18M1215 44q-3 -10 -6 -16M1224 44q3 -10 6 -17M1233 44q-3 -10 -6 -21M1242 44q3 -10 6 -21M1251 44q-3 -10 -6 -17M1260 44q3 -10 6 -16M1269 45q-3 -10 -6 -18M1278 45q3 -10 6 -16M1287 46q-3 -10 -6 -17M1296 46q3 -10 6 -21M1305 46q-3 -10 -6 -21M1314 47q3 -10 6 -17M1323 48q-3 -10 -6 -16M1332 48q3 -10 6 -18M1341 49q-3 -10 -6 -16M1350 50q3 -10 6 -17M1359 50q-3 -10 -6 -21M1368 51q3 -10 6 -21M1377 52q-3 -10 -6 -17M1386 53q3 -10 6 -16M1395 54q-3 -10 -6 -18" fill="none" stroke="#5b7a4a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-20 100L-20 48L0 50L20 52L40 54L60 55L80 57L100 58L120 59L140 60L160 60L180 60L200 60L220 59L240 58L260 57L280 56L300 54L320 53L340 51L360 49L380 47L400 46L420 44L440 43L460 42L480 41L500 40L520 40L540 40L560 40L580 41L600 42L620 43L640 45L660 46L680 48L700 50L720 52L740 54L760 55L780 57L800 58L820 59L840 60L860 60L880 60L900 60L920 59L940 58L960 57L980 56L1000 54L1020 53L1040 51L1060 49L1080 47L1100 46L1120 44L1140 43L1160 42L1180 41L1200 40L1220 40L1240 40L1260 40L1280 41L1300 42L1320 43L1340 45L1360 46L1380 48L1400 50L1420 52L1440 54L1440 100Z" fill="#9cc48f" />
          <use href="#month-mar0" transform="translate(30 49) scale(1.1)" />
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(92 20)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(154 21)" />
          </g>
          <use href="#month-mar2" transform="translate(216 55) scale(1.1)" />
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(278 16)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(340 12)" />
          </g>
          <use href="#month-mar0" transform="translate(402 42) scale(1.1)" />
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(464 7)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(526 1)" />
          </g>
          <use href="#month-mar2" transform="translate(588 38) scale(1.1)" />
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(650 9)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(712 12)" />
          </g>
          <use href="#month-mar0" transform="translate(774 52) scale(1.1)" />
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(836 19)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(898 21)" />
          </g>
          <use href="#month-mar2" transform="translate(960 53) scale(1.1)" />
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(1022 18)" />
          </g>
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(1084 8)" />
          </g>
          <use href="#month-mar0" transform="translate(1146 38) scale(1.1)" />
          <g className="month-sway month-slow" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(1208 3)" />
          </g>
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(1270 2)" />
          </g>
          <use href="#month-mar2" transform="translate(1332 40) scale(1.1)" />
          <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
            <use href="#month-mar1" transform="translate(1394 9)" />
          </g>
          <path d="M-20 100L-20 67L0 69L20 71L40 73L60 74L80 76L100 77L120 78L140 79L160 79L180 79L200 79L220 78L240 77L260 76L280 75L300 73L320 72L340 70L360 68L380 66L400 65L420 63L440 62L460 61L480 60L500 59L520 59L540 59L560 59L580 60L600 61L620 62L640 64L660 65L680 67L700 69L720 71L740 73L760 74L780 76L800 77L820 78L840 79L860 79L880 79L900 79L920 78L940 77L960 76L980 75L1000 73L1020 72L1040 70L1060 68L1080 66L1100 65L1120 63L1140 62L1160 61L1180 60L1200 59L1220 59L1240 59L1260 59L1280 60L1300 61L1320 62L1340 64L1360 65L1380 67L1400 69L1420 71L1440 73L1440 100Z" fill="var(--color-card)" />
        </svg>
      </div>
      <div className="month-band relative">
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
              <path d="M60 70Q66 113.0 60 156" fill="none" stroke="#5b7a4a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <g transform="translate(60 70) scale(1.25)">
                <circle cx="-9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="5" r="12" fill="#d9505c" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="-1" r="5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              </g>
            </g>
            <path d="M104 48Q110 102.0 104 156" fill="none" stroke="#5b7a4a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            <g transform="translate(104 48) scale(1.4)">
              <circle cx="-9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
              <circle cx="9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
              <circle cx="0" cy="5" r="12" fill="#d9505c" stroke="var(--color-ink)" strokeWidth="3" />
              <circle cx="0" cy="-1" r="5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
            </g>
            <g className="month-sway" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
              <path d="M148 84Q154 120.0 148 156" fill="none" stroke="#5b7a4a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <g transform="translate(148 84) scale(1.1)">
                <circle cx="-9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="9" cy="-4" r="12" fill="#c93a4a" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="5" r="12" fill="#d9505c" stroke="var(--color-ink)" strokeWidth="3" />
                <circle cx="0" cy="-1" r="5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              </g>
            </g>
            <g transform="translate(60 142) rotate(-40) scale(1)">
              <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="#8aa65a" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M4 0H34" fill="none" stroke="var(--color-paper)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <g transform="translate(104 138) rotate(-150) scale(1)">
              <path d="M0 0C10 -16 30 -16 42 0C30 16 10 16 0 0Z" fill="#8aa65a" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M4 0H34" fill="none" stroke="var(--color-paper)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
            <path d="M20 156H180" fill="none" stroke="var(--color-paper)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
        </div>
        {children}
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <path d="M10 156C34 104 74 92 108 118C130 90 170 92 194 156Z" fill="#9cc48f" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M10 156H194" fill="none" stroke="var(--color-paper)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
            <g transform="translate(120 60)">
              <g className="month-sun" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
                <g>
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(0)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(45)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(90)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(135)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(180)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(225)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(270)" />
                  <path d="M0 -32V-44" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" transform="rotate(315)" />
                </g>
              </g>
            </g>
            <circle cx="120" cy="60" r="24" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
            <g className="month-float" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <path d="M40 60q12 -14 20 0q8 -14 20 0" fill="none" stroke="var(--color-paper)" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          </svg>
        </div>
      </div>
    </>
  )
}
