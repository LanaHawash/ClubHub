import type { ReactNode } from 'react'

import Snow from './Snow'

export default function December({ children }: { children: ReactNode }) {
  return (
    <>
      <Snow />
      <div className="month-band relative">
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <path d="M118 22A48 48 0 1 0 158 92A40 40 0 0 1 118 22Z" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            <g className="month-float" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <g transform="translate(48 44)">
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
              <g transform="translate(166 38)">
                <path d="M0 -8V8M-2.8 -6.0L0 -3.2L2.8 -6.0M-2.8 6.0L0 3.2L2.8 6.0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -8V8M-2.8 -6.0L0 -3.2L2.8 -6.0M-2.8 6.0L0 3.2L2.8 6.0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -8V8M-2.8 -6.0L0 -3.2L2.8 -6.0M-2.8 6.0L0 3.2L2.8 6.0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
              <g transform="translate(36 126)">
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
              <g transform="translate(170 132)">
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -11V11M-3.85 -8.25L0 -4.4L3.85 -8.25M-3.85 8.25L0 4.4L3.85 8.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
            </g>
            <g transform="translate(36 138) scale(0.92)">
              <circle cx="0" cy="0" r="27" fill="#fff" stroke="var(--color-ink)" strokeWidth="4" />
              <circle cx="0" cy="-38" r="19" fill="#fff" stroke="var(--color-ink)" strokeWidth="4" />
              <path d="M-17 -52H17M-11 -53V-72H11V-53" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="-6" cy="-41" r="2.2" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              <circle cx="6" cy="-41" r="2.2" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              <path d="M0 -36L15 -32L0 -30Z" fill="#e8842c" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M-16 -23Q0 -14 16 -23" fill="none" stroke="var(--color-paper)" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M-16 -23Q0 -14 16 -23" fill="none" stroke="var(--color-rose)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
              <path d="M12 -20V-4" fill="none" stroke="var(--color-rose)" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx="0" cy="-2" r="2.5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
              <circle cx="0" cy="9" r="2.5" fill="var(--color-ink)" stroke="var(--color-ink)" strokeWidth="0" />
            </g>
          </svg>
        </div>
        {children}
        <div aria-hidden="true">
          <svg viewBox="0 0 200 170" className="block h-auto w-full overflow-visible">
            <rect x="30" y="84" width="46" height="72" rx="3" fill="#2f4170" stroke="var(--color-ink)" strokeWidth="4" />
            <rect x="38" y="94" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="38" y="114" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="38" y="134" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="56" y="94" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="56" y="114" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="56" y="134" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="82" y="62" width="48" height="94" rx="3" fill="var(--color-rose)" stroke="var(--color-ink)" strokeWidth="4" />
            <rect x="90" y="72" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="90" y="92" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="90" y="112" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="90" y="132" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="108" y="72" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="108" y="92" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="108" y="112" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="108" y="132" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="136" y="92" width="46" height="64" rx="3" fill="#2f4170" stroke="var(--color-ink)" strokeWidth="4" />
            <rect x="144" y="102" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="144" y="122" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="162" y="102" width="9" height="11" rx="1.5" fill="var(--color-butter)" stroke="var(--color-ink)" strokeWidth="2.5" />
            <rect x="162" y="122" width="9" height="11" rx="1.5" fill="#3b4d78" stroke="var(--color-ink)" strokeWidth="2.5" />
            <path d="M26 84Q38 74 52 82T80 84M78 62Q92 50 106 60T134 62M132 92Q148 82 160 90T186 92" fill="none" stroke="#fff" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M10 158H192" fill="none" stroke="#fff" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
            <g className="month-float" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
              <g transform="translate(40 34)">
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -9V9M-3.15 -6.75L0 -3.6L3.15 -6.75M-3.15 6.75L0 3.6L3.15 6.75" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
              <g transform="translate(156 46)">
                <path d="M0 -10V10M-3.5 -7.5L0 -4.0L3.5 -7.5M-3.5 7.5L0 4.0L3.5 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -10V10M-3.5 -7.5L0 -4.0L3.5 -7.5M-3.5 7.5L0 4.0L3.5 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -10V10M-3.5 -7.5L0 -4.0L3.5 -7.5M-3.5 7.5L0 4.0L3.5 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
              <g transform="translate(100 24)">
                <path d="M0 -7V7M-2.45 -5.25L0 -2.8L2.45 -5.25M-2.45 5.25L0 2.8L2.45 5.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(0)" />
                <path d="M0 -7V7M-2.45 -5.25L0 -2.8L2.45 -5.25M-2.45 5.25L0 2.8L2.45 5.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(60)" />
                <path d="M0 -7V7M-2.45 -5.25L0 -2.8L2.45 -5.25M-2.45 5.25L0 2.8L2.45 5.25" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform="rotate(120)" />
              </g>
            </g>
          </svg>
        </div>
      </div>
    </>
  )
}
