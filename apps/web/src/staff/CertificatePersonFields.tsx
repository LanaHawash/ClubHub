import type { CertificatePerson } from '../api/eventCertificateConfiguration.types'
import { CERTIFICATE_FIELD_LIMITS as limits } from '../utils/eventCertificateConfiguration'
import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminField, Switch } from './ClubAdminUI'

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
  ['professionalTitle', 'Job title', limits.professionalTitle],
  ['affiliation', 'Workplace or faculty', limits.affiliation],
] as const

export default function CertificatePersonFields({
  label, fieldPrefix, value, onChange, disabled, errors,
}: CertificatePersonFieldsProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0 rounded-[18px] bg-paper px-4 py-2">
      <legend className="sr-only">{label}</legend>
      <Switch
        checked={value !== null}
        disabled={disabled}
        onChange={checked => onChange(checked
          ? { name: '', professionalTitle: null, affiliation: null }
          : null)}
      >
        {label}
      </Switch>
      {value && (
        <div className="space-y-2.5 pb-2.5 pt-1">
          {fields.map(([key, caption, limit]) => (
            <AdminField key={key} label={caption} optional={key !== 'name'} error={errors?.[`${fieldPrefix}.${key}`]}>
              <input
                className={cx(adminInput, 'w-full min-w-0')}
                dir="auto"
                required={key === 'name'}
                maxLength={limit}
                value={value[key] ?? ''}
                onChange={event => onChange({ ...value, [key]: event.target.value })}
              />
            </AdminField>
          ))}
        </div>
      )}
    </fieldset>
  )
}
