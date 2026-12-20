import type { CertificatePerson } from '../api/eventCertificateConfiguration.types'
import { CERTIFICATE_FIELD_LIMITS as limits } from '../utils/eventCertificateConfiguration'
import { inputCls } from '../utils/uiStyles'
import { Field } from './EventAdminUI'

type CertificatePersonFieldsProps = {
  label: string
  fieldPrefix: 'presenter' | 'signOff'
  value: CertificatePerson | null
  onChange: (value: CertificatePerson | null) => void
  disabled?: boolean
  errors?: Record<string, string>
}

const fields = [
  ['name', 'Name', limits.personName],
  ['professionalTitle', 'Professional title (optional)', limits.professionalTitle],
  ['affiliation', 'Affiliation (optional)', limits.affiliation],
] as const

export default function CertificatePersonFields({
  label, fieldPrefix, value, onChange, disabled, errors,
}: CertificatePersonFieldsProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-2xl bg-paper/60 px-4 py-3">
      <legend className="sr-only">{label}</legend>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-plum)]"
          checked={value !== null}
          onChange={event => onChange(event.target.checked
            ? { name: '', professionalTitle: null, affiliation: null }
            : null)}
        />
        {label}
      </label>
      {value && fields.map(([key, caption, limit]) => (
        <Field key={key} label={caption} err={errors?.[`${fieldPrefix}.${key}`]}>
          <input
            className={inputCls}
            dir="auto"
            required={key === 'name'}
            maxLength={limit}
            value={value[key] ?? ''}
            onChange={event => onChange({ ...value, [key]: event.target.value })}
          />
        </Field>
      ))}
    </fieldset>
  )
}
