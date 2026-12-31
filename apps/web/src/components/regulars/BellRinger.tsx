export default function BellRinger() {
  return (
    <svg viewBox="-8 -30 216 198" aria-hidden="true" focusable="false" className="block h-auto w-full overflow-visible">
      <path d="M88 116V148" fill="none" stroke="var(--color-ink)" strokeWidth="21" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M88 116V148" fill="none" stroke="var(--color-plum)" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M112 116V148" fill="none" stroke="var(--color-ink)" strokeWidth="21" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M112 116V148" fill="none" stroke="var(--color-plum)" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
      <g transform="translate(86 152) rotate(0) scale(-1 1)">
        <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      </g>
      <g transform="translate(114 152) rotate(0) scale(1 1)">
        <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      </g>
      <g className="mini-pulse" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
        <path d="M20 30Q10 46 20 62M6 22Q-8 46 6 70M180 30Q190 46 180 62M194 22Q208 46 194 70" fill="none" stroke="var(--color-rose)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      </g>
      <g transform="translate(100 76)">
        <g className="mini-ring" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
          <g className="mini-tick" style={{ transformBox: 'fill-box', transformOrigin: '50% -300%' }}>
            <circle cx="0" cy="50" r="9" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" />
          </g>
          <path d="M-46 40C-34 26 -40 -34 0 -38C40 -34 34 26 46 40Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="0" cy="-44" r="7" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
          <path d="M-48 40H48" fill="none" stroke="var(--color-ink)" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-48 40H48" fill="none" stroke="var(--color-rose)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          <g className="mini-blink">
            <ellipse cx="-12" cy="-4" rx="4" ry="5" fill="var(--color-ink)" />
            <ellipse cx="12" cy="-4" rx="4" ry="5" fill="var(--color-ink)" />
          </g>
          <path d="M-10 8h20c0 15 -20 15 -20 0Z" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="-22" cy="8" r="5.5" fill="var(--color-rose)" opacity=".3" />
          <circle cx="22" cy="8" r="5.5" fill="var(--color-rose)" opacity=".3" />
          <path d="M-34 6C-54 2 -62 -14 -60 -28" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-34 6C-54 2 -62 -14 -60 -28" fill="none" stroke="var(--color-butter)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="-60" cy="-34" r="8" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
          <path d="M34 6C54 2 62 -14 60 -28" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M34 6C54 2 62 -14 60 -28" fill="none" stroke="var(--color-butter)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="60" cy="-34" r="8" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
        </g>
      </g>
    </svg>
  )
}
