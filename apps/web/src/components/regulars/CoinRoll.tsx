export default function CoinRoll() {
  return (
    <svg viewBox="-8 -30 216 198" aria-hidden="true" focusable="false" className="block h-auto w-full overflow-visible">
      <g transform="translate(150 130)">
        <g className="mini-spin" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
          <circle cx="0" cy="0" r="30" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" />
          <circle cx="0" cy="0" r="22" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" />
          <circle cx="-7" cy="-5" r="2.6" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
          <circle cx="7" cy="-5" r="2.6" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
          <path d="M-9 5q9 9 18 0" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      </g>
      <g transform="translate(80 0) scale(1 1)">
        <g className="mini-step" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
          <path d="M-9 126V150" fill="none" stroke="var(--color-ink)" strokeWidth="22" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-9 126V150" fill="none" stroke="var(--color-plum)" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" />
          <g transform="translate(-11 152) rotate(0) scale(1 1)">
            <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        </g>
        <g className="mini-step-late" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
          <path d="M9 126V150" fill="none" stroke="var(--color-ink)" strokeWidth="22" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M9 126V150" fill="none" stroke="var(--color-plum)" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" />
          <g transform="translate(11 152) rotate(0) scale(1 1)">
            <path d="M-10 -8V8H20C20 -1 12 -3 6 -8Z" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        </g>
        <path d="M16 98C30 96 38 98 46 98" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M16 98C30 96 38 98 46 98" fill="none" stroke="var(--color-rose)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="48" cy="100" r="8" fill="#dfa67c" stroke="var(--color-ink)" strokeWidth="4" />
        <path d="M-21 132C-25 108 -20 96 -9 94H9C20 96 25 108 21 132Z" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        <g transform="translate(0 58) rotate(6)">
          <circle cx="-32" cy="3" r="7" fill="#dfa67c" stroke="var(--color-ink)" strokeWidth="4" />
          <ellipse cx="0" cy="0" rx="31" ry="34" fill="#dfa67c" stroke="var(--color-ink)" strokeWidth="4" />
          <circle cx="-13.2" cy="13.2" r="5.5" fill="var(--color-rose)" opacity=".28" />
          <circle cx="22.8" cy="13.2" r="5.5" fill="var(--color-rose)" opacity=".28" />
          <path d="M7.8 6.2q4 5 -1 6" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          <g className="mini-blink">
            <ellipse cx="-5.0" cy="3.8" rx="3.6" ry="4.4" fill="var(--color-ink)" />
            <ellipse cx="17.0" cy="3.8" rx="3.6" ry="4.4" fill="var(--color-ink)" />
          </g>
          <path d="M-10.0 -9.2q5 -4 10 -1M12.0 -10.2q5 -3 10 1" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-1.0 18.2q7 7 14 0" fill="none" stroke="var(--color-ink)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M-33 -2C-38 -26 -26 -44 -4 -42C14 -54 40 -40 33 -4C29 -8 28 -14 26 -19C10 -14 -10 -16 -22 -22C-27 -16 -28 -8 -33 -2Z" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        </g>
        <path d="M12 104C28 104 36 106 42 110" fill="none" stroke="var(--color-ink)" strokeWidth="20" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M12 104C28 104 36 106 42 110" fill="none" stroke="var(--color-rose)" strokeWidth="12" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="44" cy="112" r="8" fill="#dfa67c" stroke="var(--color-ink)" strokeWidth="4" />
      </g>
    </svg>
  )
}
