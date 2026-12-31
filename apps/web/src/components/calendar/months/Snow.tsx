type Flake = { left: number; top: number; size: number; seconds: number; delay: number; soft: boolean }

/** Thinner and softer behind the lettering, so the month stays easy to read. */
const flakes: Flake[] = Array.from({ length: 110 }, (_, i) => {
  const left = (i * 37 + 11 + (i > 99 ? 0.5 : 0)) % 100
  const behindText = left > 26 && left < 74
  return behindText && i % 5 !== 0 ? null : {
    left,
    top: (i * 23 + 7) % 84,
    size: 3 + (i % 4) * 2,
    seconds: 7 + (i % 5) * 2,
    delay: i * -1.7,
    soft: behindText,
  }
}).filter(flake => flake !== null)

export default function Snow() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {flakes.map(flake => (
        <i
          key={flake.delay}
          className="month-snow"
          style={{
            left: `${flake.left}%`,
            top: `${flake.top}%`,
            width: flake.size,
            height: flake.size,
            animationDuration: `${flake.seconds}s`,
            animationDelay: `${flake.delay}s`,
            ...(flake.soft && { scale: '.8', filter: 'opacity(.45)' }),
          }}
        />
      ))}
      <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className="absolute -bottom-px left-0 block h-[34px] w-full">
        <path d="M0 34C90 4 170 14 260 30S430 48 520 22S720 6 820 30S1010 46 1090 20S1170 18 1200 28V60H0Z" fill="var(--color-lilac)" />
        <path d="M0 46C110 22 210 30 310 44S520 54 640 36S840 28 930 44S1110 50 1200 36V60H0Z" fill="var(--color-card)" />
      </svg>
    </div>
  )
}
