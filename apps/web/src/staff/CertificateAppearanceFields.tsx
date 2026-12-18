import { Check } from 'lucide-react'
import type { EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types'
import { applyCertificateLayoutPreset } from '../utils/eventCertificateConfiguration'
import { cx, inputCls } from '../utils/uiStyles'

type CertificateAppearanceFieldsProps = {
  configuration: EventCertificateConfiguration
  onChange: (configuration: EventCertificateConfiguration) => void
  disabled?: boolean
  errors?: Record<string, string>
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
      <legend className="mb-3 font-display text-xl">Certificate style</legend>
      <div className="grid grid-cols-3 gap-2">
        {(['classic', 'midnight', 'ribbon'] as const).map(layout => {
          const selected = configuration.layout === layout
          const preset = applyCertificateLayoutPreset(configuration, layout)
          const { backgroundColor, accentColor, textColor } = preset.appearance
          return (
            <button
              type="button"
              key={layout}
              aria-pressed={selected}
              className={cx(
                'min-w-0 rounded-2xl border p-2 text-xs font-semibold capitalize focus-visible:outline-rose sm:text-sm',
                selected ? 'border-plum bg-lilac/25 ring-1 ring-plum' : 'border-ink/15 hover:border-plum',
              )}
              onClick={() => { if (!selected) onChange(preset) }}
            >
              <span
                aria-hidden="true"
                className="mb-2 flex h-16 items-center justify-center rounded-lg border-4 border-double font-display text-2xl"
                style={{ backgroundColor, borderColor: accentColor, color: textColor }}
              >
                Aa
              </span>
              <span className="flex flex-wrap items-center justify-center gap-1">
                {layout}
                {selected && <Check size={14} aria-hidden="true" />}
              </span>
            </button>
          )
        })}
      </div>
      {errors?.layout && <p role="alert" className="text-sm text-[#8a1f47]">{errors.layout}</p>}
      <p className="text-xs text-ink-2">Changing styles applies its preset colors. Your wording stays the same.</p>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr))]">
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
                  className="size-11 shrink-0 cursor-pointer rounded-xl border border-ink/20 bg-white p-1 disabled:cursor-default"
                  disabled={fallback}
                  value={/^#[\da-f]{6}$/i.test(hex) ? hex : '#000000'}
                  onChange={event => change(event.target.value.toUpperCase())}
                />
                <input
                  aria-label={label + ' hexadecimal color'}
                  className={cx(inputCls, 'min-w-0 font-mono')}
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
