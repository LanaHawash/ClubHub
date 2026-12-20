import { useEffect, useState, type CSSProperties } from 'react'
import { markCelebrated, shouldCelebrate } from '../utils/certificatePresentation'
import { cx } from './figmaUIUtils'

const confettiTones = ["#f177a5", "#b293ed", "#f6cf51", "#70c8a5", "#f39c72"];
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function CertificateConfetti({ storageKey }: { storageKey: string }) {
  const [celebrate] = useState(() => shouldCelebrate(storageKey, reduceMotion()))
  useEffect(() => {
    if (!celebrate) return
    const shown = window.setTimeout(() => {
      if (!reduceMotion()) markCelebrated(storageKey)
    }, 330)
    return () => window.clearTimeout(shown)
  }, [celebrate, storageKey])
  if (!celebrate) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden motion-reduce:hidden">
      {Array.from({ length: 44 }, (_, i) => {
        const left = i % 2 === 0;
        const x = 54 + ((i * 41) % 310);
        const y = 135 + ((i * 59) % 265);
        return <span key={i} className={cx("absolute bottom-2 block border border-ink/20 motion-safe:animate-[certificate-confetti_1.75s_cubic-bezier(0.15,0.7,0.4,1)_both]", left ? "left-2" : "right-2", i % 3 ? "h-3.5 w-2 rounded-sm" : "size-2.5 rounded-full")} style={{
          backgroundColor: confettiTones[Math.floor(i / 2) % confettiTones.length], animationDelay: `${60 + (i % 11) * 17}ms`,
          "--confetti-x": left ? `min(${x}px, 44vw)` : `calc(-1 * min(${x}px, 44vw))`,
          "--confetti-y": `calc(-1 * min(${y}px, 58dvh))`, "--confetti-spin": `${(i % 7 + 1) * (left ? 50 : -50)}deg`,
        } as CSSProperties} />;
      })}
    </div>
  );
}
