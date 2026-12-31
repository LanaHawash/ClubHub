export default function Hourglass() {
  return (
    <svg viewBox="-8 -30 216 198" aria-hidden="true" focusable="false" className="block h-auto w-full overflow-visible">
      <g className="mini-step" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
        <path d="M86 128V148" fill="none" stroke="var(--color-ink)" strokeWidth="21" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M86 128V148" fill="none" stroke="var(--color-plum)" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
        <g transform="translate(84 152) rotate(0) scale(1 1)">
          <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      </g>
      <g className="mini-step-late" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
        <path d="M114 128V148" fill="none" stroke="var(--color-ink)" strokeWidth="21" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M114 128V148" fill="none" stroke="var(--color-plum)" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
        <g transform="translate(116 152) rotate(0) scale(1 1)">
          <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      </g>
      <g transform="translate(100 68)">
        <g className="mini-tilt" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
          <path d="M-28 -48H28C28 -20 8 -10 6 0C8 10 28 20 28 48H-28C-28 20 -8 10 -6 0C-8 -10 -28 -20 -28 -48Z" fill="#eef3fa" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-20 -30H20C18 -14 6 -8 0 -2C-6 -8 -18 -14 -20 -30Z" fill="var(--color-butter)" />
          <path className="mini-sand" d="M0 0V40" stroke="var(--color-butter)" strokeWidth="4" strokeDasharray="4 5" />
          <path d="M-26 46C-20 26 20 26 26 46Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="0" strokeLinejoin="round" strokeLinecap="round" />
          <rect x="-36" y="-60" width="72" height="13" rx="5" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" />
          <rect x="-36" y="47" width="72" height="13" rx="5" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" />
          <g className="mini-blink">
            <ellipse cx="-9" cy="-32" rx="3.4" ry="4.4" fill="var(--color-ink)" />
            <ellipse cx="9" cy="-32" rx="3.4" ry="4.4" fill="var(--color-ink)" />
          </g>
          <path d="M-6 -22q6 6 12 0" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-28 -34C-48 -34 -54 -46 -52 -58" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-28 -34C-48 -34 -54 -46 -52 -58" fill="none" stroke="var(--color-plum)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="-52" cy="-62" r="8" fill="#f0c39f" stroke="var(--color-ink)" strokeWidth="4" />
          <path d="M28 -34C46 -30 50 -18 46 -8" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M28 -34C46 -30 50 -18 46 -8" fill="none" stroke="var(--color-plum)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="46" cy="-4" r="8" fill="#f0c39f" stroke="var(--color-ink)" strokeWidth="4" />
        </g>
      </g>
    </svg>
  )
}
