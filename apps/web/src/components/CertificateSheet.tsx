import type { CSSProperties } from 'react'
import type { SheetData } from '../utils/certificatePresentation'
import { cx } from './figmaUIUtils'

const abbr = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w) && !["of", "the", "and", "for"].includes(w.toLowerCase()))
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const palette = (dark: boolean) => dark
  ? { paper: "#292a29", ink: "#fff9ef", muted: "#e1d8c9", seal: "#363733", metal: "#f5d968" }
  : { paper: "#fffdf7", ink: "#1a1028", muted: "#5d5470", seal: "#f6f1e9", metal: "#1a1028" };
const sealRibbon = "M8.21 13.89 7 23l5-3 5 3-1.21-9.12";
const clubMonogram = (club: string) => [...(abbr(club) || club.trim().toUpperCase())].slice(0, 4).join("");

const corners = ["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"];

export default function CertificateSheet({ certificate: c, reveal = false }: { certificate: SheetData; reveal?: boolean }) {
  const { style, accentColor: accent, message } = c;
  const dark = style === "Midnight";
  const ribbon = style === "Ribbon";
  const colors = palette(dark);
  const enter = (delay: number) => reveal ? {
    className: "motion-safe:animate-[certificate-reveal_0.48s_ease-out_both]",
    style: { animationDelay: `${delay}ms` },
  } : {};
  return (
    <figure
      className={cx("relative isolate grid min-w-0 content-center overflow-hidden rounded-sm px-7 pb-18 pt-8 text-center [overflow-wrap:anywhere] sm:min-h-84 sm:px-12 sm:pb-22 sm:pt-10", reveal && "motion-safe:animate-[certificate-sheet_0.65s_cubic-bezier(0.2,0.75,0.25,1)_both]")}
      style={{ "--certificate-accent": accent, "--certificate-trim": c.trimColor ?? accent, "--certificate-muted": colors.muted, backgroundColor: c.backgroundColor, color: c.textColor } as CSSProperties}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 border border-[var(--certificate-accent)] sm:inset-4">
        {corners.map((position) => <span key={position} className={cx("absolute size-4 border-[var(--certificate-trim)]", position)} />)}
      </div>
      {!dark && !ribbon && <div aria-hidden="true" className="pointer-events-none absolute inset-4 border border-[var(--certificate-trim)]/40 sm:inset-5" />}
      {ribbon && <div aria-hidden="true" className="pointer-events-none absolute -right-12 top-5 h-5 w-40 rotate-45 border-y-2 border-[var(--certificate-trim)] bg-[var(--certificate-accent)]" />}
      <div className="relative grid justify-items-center">
        <div {...enter(170)}>
          <div className="mx-auto grid size-11 place-items-center rounded-full border-2 border-[var(--certificate-accent)]" style={{ background: colors.seal, color: colors.metal }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="7" /><path d={sealRibbon} />
            </svg>
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--certificate-muted)]">{c.club}</p>
        </div>
        <div {...enter(325)}>
          <p className="mt-3 font-display text-3xl leading-none sm:text-5xl">{c.title}</p>
        </div>
        <div {...enter(470)}>
          <p className="mt-3 text-sm">{c.label}</p>
          <p className="mt-1 font-display text-3xl leading-none italic sm:text-4xl">{c.recipient}</p>
        </div>
        <div {...enter(620)}>
          {message?.trim() && <p className="mx-auto mt-4 max-w-md whitespace-pre-wrap text-sm">{message?.trim()}</p>}
          <p className="mt-1 text-base font-bold">{c.event}</p>
          <div className="mx-auto mt-3 h-px w-12 bg-[var(--certificate-accent)]" aria-hidden="true" />
          <div className="mt-2 space-y-1 text-sm text-[var(--certificate-muted)]">
            {c.institution && <p>{c.institution}</p>}
            {c.presenter && <p>Presented by {c.presenter}</p>}
            {c.preparedBy && <p>Prepared by {c.preparedBy}</p>}
            {c.signOff && <p>{c.signOff}</p>}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-5 right-5 sm:bottom-7 sm:right-7">
        <div {...enter(760)}>
          <span className="relative grid size-12 place-items-center rounded-full border-2 border-[var(--certificate-accent)] font-display text-base leading-none italic sm:size-14 sm:text-lg" style={{ backgroundColor: colors.seal, color: colors.metal }}>
            <span className="absolute inset-0.75 rounded-full border border-dashed" style={{ borderColor: c.trimColor ?? colors.metal }} />
            {clubMonogram(c.club)}
          </span>
        </div>
      </div>
    </figure>
  );
}
