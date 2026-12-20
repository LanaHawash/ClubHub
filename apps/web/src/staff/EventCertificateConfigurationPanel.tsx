import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EventApiError } from '../api/events'
import { updateEventCertificateConfiguration } from '../api/eventCertificateConfiguration'
import type {
  EventCertificateConfiguration as Design,
  EventCertificateConfigurationResponse as Saved,
} from '../api/eventCertificateConfiguration.types'
import { useEventCertificateConfiguration } from '../hooks/useEventCertificateConfiguration'
import {
  CERTIFICATE_FIELD_LIMITS as limits,
  createDefaultCertificateConfiguration,
  equalCertificateConfigurations,
  normalizeCertificateConfigurationInput as normalize,
  validateCertificateConfigurationInput as validate,
} from '../utils/eventCertificateConfiguration'
import { inputCls } from '../utils/uiStyles'
import { Btn, Field, Panel } from './EventAdminUI'
import CertificateAppearanceFields from './CertificateAppearanceFields'
import CertificatePersonFields from './CertificatePersonFields'
import EventCertificatePreview, { type PreviewEvent } from './EventCertificatePreview'

export type CertificateEditorState = {
  loaded: boolean
  dirty: boolean
  saving: boolean
  locked: boolean
}

type EventCertificateConfigurationPanelProps = {
  onStateChange?: (state: CertificateEditorState) => void
  batchIssued?: boolean
  issuing?: boolean
  accessToken: string
  event: PreviewEvent & { id: string }
}

const content = [
  ['title', 'Certificate title'],
  ['presentedToLabel', 'Presented-to label'],
  ['description', 'Recognition message (optional)'],
  ['hostingInstitution', 'Hosting institution (optional)'],
  ['preparedBy', 'Prepared by (optional)'],
] as const

export default function EventCertificateConfigurationPanel(props: EventCertificateConfigurationPanelProps) {
  return (
    <Panel className="mt-6 min-w-0">
      <Editor key={JSON.stringify([props.accessToken, props.event.id])} {...props} />
    </Panel>
  )
}

function Editor({ accessToken, event, onStateChange, batchIssued, issuing }: EventCertificateConfigurationPanelProps) {
  const eventId = event.id
  const { data, error, refresh } = useEventCertificateConfiguration(accessToken, eventId)
  const [seen, setSeen] = useState<Saved | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [editable, setDraft] = useState<Design | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const [failure, setFailure] = useState('')
  const [success, setSuccess] = useState(false)
  const [issued, setIssued] = useState(false)

  const draft = batchIssued && saved ? saved.certificateConfiguration : editable
  const dirty = Boolean(saved && draft &&
    !equalCertificateConfigurations(saved.certificateConfiguration, draft))

  const locked = Boolean(batchIssued || issued || saved?.locked || saved?.canEdit === false)
  const loaded = Boolean(data && saved && draft && !error)

  useLayoutEffect(() => {
    onStateChange?.({ loaded, dirty, saving, locked })
  }, [onStateChange, loaded, dirty, saving, locked])

  useEffect(() => {
    if (batchIssued) refresh()
  }, [batchIssued, refresh])

  // Focus refreshes can arrive while editing. Only a server lock supersedes a dirty draft.
  if (data && data !== seen) {
    setSeen(data)
    if (!saving || data.locked || !data.canEdit) {
      setSaved(data)
      if (!dirty || batchIssued || issued || data.locked || !data.canEdit) {
        setDraft(normalize(data.certificateConfiguration))
        setErrors({})
      }
      if (data.locked) setIssued(true)
      if (data.locked || !data.canEdit) {
        setSuccess(false)
        setFailure('')
      }
    }
  }

  const retry = error && (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
      <Btn v="ghost" size="sm" onClick={refresh}>Retry</Btn>
    </div>
  )
  const notice = (batchIssued || issued) && (
    <p role="status" className="mb-4 rounded-xl bg-butter/30 p-3 text-sm font-semibold">
      Certificates have already been issued. This certificate design is permanently locked.
    </p>
  )

  if (!saved || !draft) {
    return <>{notice}{retry || <p role="status">Loading certificate design…</p>}</>
  }

  const disabled = locked || saving || Boolean(issuing)
  const baseline = saved.certificateConfiguration

  function edit(next: Design) {
    if (disabled) return
    setDraft(next)
    setErrors(validate(normalize(next)))
    setFailure('')
    setSuccess(false)
  }

  function restore(reset: boolean) {
    if (disabled) return
    if (dirty && !window.confirm(reset
      ? 'Discard your unsaved changes and reset to the standard design?'
      : 'Discard your unsaved certificate changes?')) return

    edit(reset ? createDefaultCertificateConfiguration() : normalize(baseline))
  }

  async function save() {
    if (!draft || !dirty || disabled || submitting.current) return
    const input = normalize(draft)
    const issues = validate(input)
    setErrors(issues)
    if (Object.keys(issues).length) return

    submitting.current = true
    setSaving(true)
    setFailure('')
    setSuccess(false)
    try {
      const result = await updateEventCertificateConfiguration(accessToken, eventId, input)
      setSaved(result)
      setDraft(normalize(result.certificateConfiguration))
      setSuccess(true)
      if (result.locked) setIssued(true)
      refresh()
    } catch (cause) {
      if (cause instanceof EventApiError && cause.code === 'CERTIFICATE_CONFIGURATION_LOCKED') {
        // Never preview the rejected draft while awaiting the authoritative locked design.
        setIssued(true)
        setSaved(null)
        setDraft(null)
        setErrors({})
        refresh()
      } else {
        setFailure(cause instanceof Error ? cause.message : 'Unable to save the certificate design.')
      }
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-3xl leading-none">Design the certificate</h2>
          <p className="mt-1 text-sm text-ink-2">Certificate design for attendees and organizers.</p>
        </div>
        <Btn v="ghost" className="min-h-11" disabled={disabled} onClick={() => restore(true)}>
          Reset to standard design
        </Btn>
      </div>
      {retry}
      {notice}
      {!issued && !batchIssued && !saved.canEdit && <p role="status" className="mb-4 rounded-xl bg-paper p-3 text-sm font-semibold">This certificate design is read-only.</p>}
      <div className="grid items-start gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,23rem),1fr))]">
        <div className="min-w-0 space-y-5">
          <CertificateAppearanceFields
            configuration={draft}
            onChange={edit}
            disabled={disabled}
            errors={errors}
          />
          <fieldset disabled={disabled} className="min-w-0 space-y-4">
            <legend className="mb-2 text-sm font-semibold">Certificate content</legend>
            {content.map(([key, label]) => {
              const props = {
                className: inputCls,
                maxLength: limits[key],
                value: draft[key] ?? '',
                required: key === 'title' || key === 'presentedToLabel',
              }
              return (
                <Field key={key} label={label} err={errors[key]}>
                  {key === 'description' ? (
                    <textarea {...props} className={inputCls + ' min-h-20 resize-y'} dir="auto" rows={4}
                      onChange={event => edit({ ...draft, description: event.target.value })} />
                  ) : (
                    <input {...props} dir="auto"
                      onChange={event => edit({ ...draft, [key]: event.target.value })} />
                  )}
                </Field>
              )
            })}
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="size-5 accent-[var(--color-plum)]"
                checked={draft.showEventDate}
                onChange={event => edit({ ...draft, showEventDate: event.target.checked })} />
              Show event date
            </label>
          </fieldset>
          <CertificatePersonFields
            fieldPrefix="presenter" label="Presenter" value={draft.presenter}
            onChange={presenter => edit({ ...draft, presenter })} disabled={disabled} errors={errors}
          />
          <CertificatePersonFields
            fieldPrefix="signOff" label="Authorized sign-off" value={draft.signOff}
            onChange={signOff => edit({ ...draft, signOff })} disabled={disabled} errors={errors}
          />
        </div>
        <div className="min-w-0">
          <EventCertificatePreview event={event} official={{ accessToken, eventId }} configuration={draft} />
        </div>
      </div>
      <div className="mt-6 space-y-3 border-t border-ink/10 pt-5">
        {failure && <p role="alert" className="text-sm text-[#8a1f47]">{failure}</p>}
        {success && <p role="status" className="text-sm text-[#16342a]">Certificate design saved.</p>}
        {dirty && !locked && <p role="status" className="text-sm text-ink-2">Unsaved changes</p>}
        <div className="flex flex-wrap gap-3">
          <Btn v="ghost" disabled={disabled || !dirty} onClick={() => restore(false)}>Discard changes</Btn>
          <Btn disabled={disabled || !dirty} onClick={save}>
            {saving ? 'Saving…' : 'Save certificate design'}
          </Btn>
        </div>
      </div>
    </>
  )
}
