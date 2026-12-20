import { Award } from 'lucide-react'
import type { EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types'
import { applyCertificateLayoutPreset } from '../utils/eventCertificateConfiguration'
import { cx, inputCls } from '../utils/uiStyles'

type CertificateAppearanceFieldsProps = {
  configuration: EventCertificateConfiguration
  onChange: (configuration: EventCertificateConfiguration) => void
  disabled?: boolean
  errors?: Record<string, string>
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
    <fieldset className="min-w-0 space-y-4" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold">Template</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {(['classic', 'midnight', 'ribbon'] as const).map(layout => {
          const selected = configuration.layout === layout
          const preset = applyCertificateLayoutPreset(configuration, layout)
          return (
            <button
              type="button"
              key={layout}
              aria-pressed={selected}
              className={cx(
                'flex min-h-11 min-w-0 items-center gap-2 rounded-xl border-2 p-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum',
                selected ? 'border-ink bg-paper' : 'border-ink/15 hover:border-ink/40',
              )}
              onClick={() => { if (!selected) onChange(preset) }}
            >
              <span
                aria-hidden="true"
                className={cx('grid h-8 w-9 shrink-0 place-items-center rounded border',
                  layout === 'midnight' ? 'bg-[#292a29] text-butter' : 'bg-[#fffcf4] text-ink')}
                style={{ borderColor: appearance.accentColor }}
              >
                <Award size={15} />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block font-bold capitalize">{layout}</span>
                <span className="block text-ink-2">{descriptions[layout]}</span>
              </span>
            </button>
          )
        })}
      </div>
      {errors?.layout && <p role="alert" className="text-sm text-[#8a1f47]">{errors.layout}</p>}
      <p className="text-xs text-ink-2">Changing styles applies its preset colors. Your wording stays the same.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {colors.map(([key, label]) => {
          const hex = appearance[key] ?? appearance.accentColor
          const fallback = key === 'trimColor' && !separate
          const error = errors?.['appearance.' + key]
          const change = (color: string) => onChange({
            ...configuration, appearance: { ...appearance, [key]: color },
          })
          return (
            <div key={key} className="min-w-0">
              <p className="mb-1.5 text-sm font-semibold">{label} color</p>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={label + ' color picker'}
                  className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-ink/25 bg-card p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum disabled:cursor-default"
                  disabled={fallback}
                  value={/^#[\da-f]{6}$/i.test(hex) ? hex : '#000000'}
                  onChange={event => change(event.target.value.toUpperCase())}
                />
                <input
                  aria-label={label + ' hexadecimal color'}
                  className={cx(inputCls, 'min-w-0 font-mono uppercase')}
                  disabled={fallback}
                  value={hex}
                  spellCheck={false}
                  aria-invalid={Boolean(error)}
                  onChange={event => change(event.target.value)}
                />
              </div>
              {error && <p role="alert" className="mt-1 text-sm text-[#8a1f47]">{error}</p>}
            </div>
          )
        })}
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-plum)]"
          checked={separate}
          onChange={event => toggleTrim(event.target.checked)}
        />
        Use a separate trim color
      </label>
    </fieldset>
  )
}
