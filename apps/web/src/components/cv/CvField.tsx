import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

import { cx } from '../../utils/uiStyles'
import { cvInputCls, cvLabelCls } from './cvStyles'

export default function CvField({ label, error, className, onValue, ...input }: {
  label: ReactNode
  error?: string
  onValue: (value: string) => void
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div className={cx(cvLabelCls, className)}>
      <label htmlFor={id}>{label}</label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => onValue(event.target.value)}
        className={cx(cvInputCls, error && 'border-rose ring-2 ring-rose')}
      />
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-[#6e1630]">{error}</p>}
    </div>
  )
}
