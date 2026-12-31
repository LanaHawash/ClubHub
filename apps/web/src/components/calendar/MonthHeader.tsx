import { Suspense, type ReactNode } from 'react'

import { monthCurves, monthThemes } from './monthThemes'
import './calendar.css'

const december = 11

function Lettering({ month }: { month: number }) {
  const { name, text, shadow, curve } = monthThemes[month]
  const path = `month-curve-${month}`
  return (
    <h3 className="mx-auto w-full max-w-[560px]">
      <svg viewBox="0 0 640 190" role="img" aria-label={name} className="block h-auto w-full overflow-visible">
        <path id={path} d={monthCurves[curve]} fill="none" />
        {[shadow, text].map((fill, i) => (
          <text
            key={fill}
            className="font-display italic"
            fontSize={name.length < 9 ? 128 : 116}
            letterSpacing={name.length < 5 ? 14 : name.length < 7 ? 8 : 2}
            textAnchor="middle"
            fill={fill}
            transform={i === 0 ? 'translate(5 5)' : undefined}
          >
            <textPath href={`#${path}`} startOffset="50%">{name}</textPath>
          </text>
        ))}
      </svg>
    </h3>
  )
}

/** The top of a calendar month: its own colour, drawings, ground and movement. */
export default function MonthHeader({ month, children }: { month: number; children: ReactNode }) {
  const { band, text, Drawing } = monthThemes[month]
  const lettering = <Lettering month={month} />
  return (
    <header className="relative" style={{ background: band, color: text }}>
      <Suspense fallback={<div className="month-band relative"><div />{lettering}<div /></div>}>
        <Drawing>{lettering}</Drawing>
      </Suspense>
      <div className="relative">
        {children}
        <div className={month === december ? 'h-[22px]' : 'month-ground-space'} />
      </div>
    </header>
  )
}
