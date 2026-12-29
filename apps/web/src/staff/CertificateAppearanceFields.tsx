import type { EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types'
import { applyCertificateLayoutPreset } from '../utils/eventCertificateConfiguration'
import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { Switch } from './ClubAdminUI'

type CertificateAppearanceFieldsProps = {
  configuration: EventCertificateConfiguration
  onChange: (configuration: EventCertificateConfiguration) => void
  disabled?: boolean
  errors?: Record<string, string>
}

const samples = {
  classic: ['#FFFDF7', '#8A5A24'],
  midnight: ['#292A29', '#D4AF37'],
  ribbon: ['#FFFDF7', '#8A1C3B'],
}

const descriptions = {
  classic: 'Double frame',
  midnight: 'Dark paper',
  ribbon: 'Corner ribbon',
}

const colors = [
  ['backgroundColor', 'Background'],
  ['textColor', 'Text'],
  ['accentColor', 'Accent'],
  ['trimColor', 'Trim'],
] as const

export default function CertificateAppearanceFields({
  configuration, onChange, disabled, errors,
}: CertificateAppearanceFieldsProps) {
  const { appearance } = configuration
  const separate = appearance.trimColor !== undefined

  function toggleTrim(enabled: boolean) {
    const next = { ...appearance }
    if (enabled) next.trimColor = appearance.accentColor
    else delete next.trimColor
    onChange({ ...configuration, appearance: next })
  }

  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className="sr-only">Certificate style</legend>
      <div className="flex flex-wrap gap-2">
        {(['classic', 'midnight', 'ribbon'] as const).map(layout => {
          const selected = configuration.layout === layout
          const [paper, ink] = samples[layout]
          return (
            <button
              type="button"
              key={layout}
              aria-pressed={selected}
              className={cx(
                'min-w-0 flex-[1_1_90px] rounded-2xl px-2 py-2.5 text-center focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:cursor-not-allowed',
                selected
                  ? 'bg-[#e6ecf8] shadow-[inset_0_0_0_2px_var(--color-plum)]'
                  : 'shadow-[inset_0_0_0_1px_rgb(18_26_46/.15)] enabled:hover:shadow-[inset_0_0_0_1px_rgb(18_26_46/.45)]',
              )}
              onClick={() => { if (!selected) onChange(applyCertificateLayoutPreset(configuration, layout)) }}
            >
              <span
                aria-hidden="true"
                className="grid h-[50px] place-items-center rounded-lg font-display text-2xl leading-none"
                style={{ background: paper, color: ink }}
              >
                Aa
              </span>
              <span className="mt-1.5 block font-semibold capitalize">{layout}</span>
              <span className="block text-[13px] text-ink-2">{descriptions[layout]}</span>
            </button>
          )
        })}
      </div>
      {errors?.layout && <p role="alert" className="mt-2 text-sm font-semibold text-[#6e1630]">{errors.layout}</p>}
      <div className="mt-[18px] grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
        {colors.filter(([key]) => key !== 'trimColor' || separate).map(([key, label]) => {
          const hex = appearance[key] ?? appearance.accentColor
          const error = errors?.['appearance.' + key]
          const change = (color: string) => onChange({
            ...configuration, appearance: { ...appearance, [key]: color },
          })
          return (
            <div key={key} className="min-w-0">
              <p className="mb-1.5 font-semibold">{label}</p>
              <div className="flex gap-2">
                <input
                  type="color"
                  aria-label={label + ' colour'}
                  className="h-[46px] w-12 shrink-0 cursor-pointer rounded-xl border border-ink/25 bg-card p-1 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:cursor-default"
                  value={/^#[\da-f]{6}$/i.test(hex) ? hex : '#000000'}
                  onChange={event => change(event.target.value.toUpperCase())}
                />
                <input
                  aria-label={label + ' colour code'}
                  className={cx(adminInput, 'w-full min-w-0 !px-3 font-mono uppercase')}
                  value={hex}
                  maxLength={7}
                  spellCheck={false}
                  aria-invalid={Boolean(error)}
                  onChange={event => change(event.target.value)}
                />
              </div>
              {error && <p role="alert" className="mt-1 text-sm font-semibold text-[#6e1630]">{error}</p>}
            </div>
          )
        })}
      </div>
      <div className="mt-2.5">
        <Switch checked={separate} onChange={toggleTrim} disabled={disabled}>
          Different colour for the trim
        </Switch>
      </div>
    </fieldset>
  )
}
