import { useId } from 'react'

export default function CertificateStamp({ className }: { className?: string }) {
  const ring = useId()
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" className={className}>
      <path id={ring} d="M60 60m-41 0a41 41 0 1 1 82 0a41 41 0 1 1 -82 0" fill="none" />
      <g fill="none" stroke="var(--color-rose)" strokeWidth="1.5">
        <circle cx="60" cy="60" r="56" strokeWidth="4" />
        <circle cx="60" cy="60" r="50.5" />
        <circle cx="60" cy="60" r="32" strokeDasharray="3 3" />
      </g>
      <text className="font-sans font-bold" fontSize="13.4" letterSpacing="2.6" fill="var(--color-rose)">
        <textPath href={`#${ring}`}>CERTIFICATE • EARNED •</textPath>
      </text>
      <path d="M60 38l6.5 13.4 14.7 2-10.7 10.3 2.6 14.6L60 71.3l-13.1 7 2.6-14.6L38.8 53.4l14.7-2z" fill="var(--color-rose)" />
    </svg>
  )
}
