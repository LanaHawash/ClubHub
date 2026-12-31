import { clubTone, getClubInitials } from '../utils/clubPresentation'

const petals = Array.from({ length: 12 }, (_, i) => ({
  x: (60 + 38 * Math.cos((i * Math.PI) / 6)).toFixed(1),
  y: (58 + 38 * Math.sin((i * Math.PI) / 6)).toFixed(1),
}))

const seals = {
  QUALIFIED: { color: '#1d6b4f', mark: 'M-7 0l5 5 9-10', tilt: 0 },
  EXPIRED: { color: '#8a1c3b', mark: 'M-6-6 6 6M6-6-6 6', tilt: -16 },
  WITHDRAWN: { color: '#4f5871', mark: 'M7 0H-7M-1-6l-6 6 6 6', tilt: 10 },
}

/** A ribbon in the club's colours. The seal says how the nomination ended. */
export default function AwardRibbon({
  clubId, clubName, result,
}: {
  clubId: string
  clubName: string
  result: keyof typeof seals
}) {
  const [background, color] = clubTone(clubId)
  const seal = seals[result]
  const initials = getClubInitials(clubName).slice(0, 5)

  return (
    <svg
      width="120"
      height="150"
      viewBox="0 0 120 150"
      aria-hidden="true"
      focusable="false"
      className="h-auto w-[92px] shrink-0 self-start sm:w-[120px]"
      style={{ transform: seal.tilt ? `rotate(${seal.tilt}deg)` : undefined }}
    >
      <g fill={background} stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round">
        <path d="M42 86 28 142l16-9 12 13 6-54z" />
        <path d="M78 86l14 56-16-9-12 13-6-54z" />
        {petals.map((petal, i) => <circle key={i} cx={petal.x} cy={petal.y} r="13" />)}
      </g>
      <circle cx="60" cy="58" r="40" fill={background} />
      <circle cx="60" cy="58" r="33" fill="none" stroke={color} strokeWidth="2.5" strokeDasharray="2 6" strokeLinecap="round" />
      <text
        x="60"
        y={initials.length > 4 ? 65 : 67}
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontStyle="italic"
        fontSize={initials.length > 4 ? 19 : 26}
        fill={color}
      >
        {initials}
      </text>
      <g transform="translate(92 34)">
        <circle r="17" fill={seal.color} stroke="var(--color-card)" strokeWidth="4" />
        <path d={seal.mark} fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  )
}
