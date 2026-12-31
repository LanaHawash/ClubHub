import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminField, AdminMessage, Choice, Pill, Switch } from './ClubAdminUI'
import CertificateAppearanceFields from './CertificateAppearanceFields'
import CertificatePersonFields from './CertificatePersonFields'
import EventCertificatePreview, { type PreviewEvent } from './EventCertificatePreview'
import { useConfirmation } from '../components/ConfirmationProvider'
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
  /** Takes the place of the design boxes once the certificates are sent. */
  sentTo?: ReactNode
}

type Part = 'style' | 'words' | 'people'

/** Which part of the design a problem belongs to, so it is never hidden. */
function partOf(field: string): Part {
  if (field.startsWith('presenter') || field.startsWith('signOff')) return 'people'
  return field.startsWith('appearance') || field === 'layout' ? 'style' : 'words'
}

const content = [
  ['title', 'Title', false],
  ['presentedToLabel', 'Above the student name', false],
  ['description', 'Message', true],
  ['hostingInstitution', 'Hosting institution', true],
  ['preparedBy', 'Prepared by', true],
] as const

export default function EventCertificateConfigurationPanel(props: EventCertificateConfigurationPanelProps) {
  return (
    <Editor key={JSON.stringify([props.accessToken, props.event.id])} {...props} />
  )
}

function Editor({ accessToken, event, onStateChange, batchIssued, issuing, sentTo }: EventCertificateConfigurationPanelProps) {
  const confirmAction = useConfirmation()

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
  const [part, setPart] = useState<Part>('style')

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
    <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3">
      <p className="min-w-0 flex-1 text-[#6e1630]">{error}</p>
      <Pill tone="ghost" onClick={refresh}>Try again</Pill>
    </div>
  )

  if (!saved || !draft) {
    return <>{retry || <p role="status" className="mt-5 text-ink-2">Loading the certificate design…</p>}</>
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

 async function restore(reset: boolean) {
  if (disabled) return

  if (
    dirty &&
    !((reset
    ? await confirmAction('Your words, colours and style for this certificate are removed.', {
    kind: 'care',
    character: 'writer',
    title: 'Back to the standard design?',
    cancelLabel: 'Keep my design',
    confirmLabel: 'Start again',
  })
    : await confirmAction('The certificate goes back to the last design you saved.', {
    kind: 'ask',
    character: 'writer',
    title: 'Undo your changes?',
    cancelLabel: 'Keep editing',
    confirmLabel: 'Undo changes',
  })))
  ) return

  if (submitting.current) return

  edit(
    reset
      ? createDefaultCertificateConfiguration()
      : normalize(baseline),
  )
}

  async function save() {
    if (!draft || !dirty || disabled || submitting.current) return
    const input = normalize(draft)
    const issues = validate(input)
    setErrors(issues)
    const [problem] = Object.keys(issues)
    if (problem) {
      setPart(partOf(problem))
      return
    }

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

  const problems = Object.keys(errors).length > 0

  return (
    <>
      {retry}
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[1.35_1_min(420px,100%)]">
          <EventCertificatePreview event={event} official={{ accessToken, eventId }} configuration={draft} />
        </div>
        {locked && sentTo ? (
          <div className="min-w-0 flex-[1_1_min(340px,100%)]">{sentTo}</div>
        ) : (
          <section className="min-w-0 flex-[1_1_min(380px,100%)] rounded-[26px] border border-ink/10 bg-card px-5 py-6 sm:px-6">
            {locked && (
              <p role="status" className="mb-4 rounded-[18px] bg-paper-2 px-4 py-3 font-semibold">
                {batchIssued || issued || saved.locked
                  ? 'The certificates were sent, so this design is locked.'
                  : `Only ${event.club.name} can change this design.`}
              </p>
            )}
            <div role="group" aria-label="Certificate design" className="flex flex-wrap gap-2">
              {([['style', 'Style'], ['words', 'Words'], ['people', 'People']] as [Part, string][])
                .map(([key, label]) => (
                  <Choice key={key} active={part === key} onClick={() => setPart(key)}>{label}</Choice>
                ))}
            </div>
            <div className="mt-[18px]">
              {part === 'style' && (
                <CertificateAppearanceFields
                  configuration={draft}
                  onChange={edit}
                  disabled={disabled}
                  errors={errors}
                />
              )}
              {part === 'words' && (
                <fieldset disabled={disabled} className="min-w-0 space-y-3">
                  <legend className="sr-only">Words on the certificate</legend>
                  {content.map(([key, label, optional]) => {
                    const box = {
                      className: cx(adminInput, 'w-full min-w-0'),
                      maxLength: limits[key],
                      value: draft[key] ?? '',
                      required: !optional,
                    }
                    return (
                      <AdminField key={key} label={label} optional={optional} error={errors[key]}>
                        {key === 'description' ? (
                          <textarea {...box} className={cx(box.className, 'min-h-24 resize-y py-3')} dir="auto" rows={3}
                            onChange={event => edit({ ...draft, description: event.target.value })} />
                        ) : (
                          <input {...box} dir="auto"
                            onChange={event => edit({ ...draft, [key]: event.target.value })} />
                        )}
                      </AdminField>
                    )
                  })}
                  <Switch checked={draft.showEventDate}
                    onChange={showEventDate => edit({ ...draft, showEventDate })}>
                    Show the event date
                  </Switch>
                </fieldset>
              )}
              {part === 'people' && (
                <div className="space-y-3">
                  <CertificatePersonFields
                    fieldPrefix="presenter" label="Presenter" value={draft.presenter}
                    onChange={presenter => edit({ ...draft, presenter })} disabled={disabled} errors={errors}
                  />
                  <CertificatePersonFields
                    fieldPrefix="signOff" label="Authorized signature" value={draft.signOff}
                    onChange={signOff => edit({ ...draft, signOff })} disabled={disabled} errors={errors}
                  />
                </div>
              )}
            </div>
            {!locked && (
              <div className="mt-4 space-y-3 border-t border-ink/10 pt-4">
                {failure && <AdminMessage failed>{failure}</AdminMessage>}
                {success && !dirty && <p role="status" className="font-semibold text-[#16342a]">Design saved.</p>}
                {problems && (
                  <p role="alert" className="font-semibold text-[#6e1630]">
                    {Object.values(errors)[0]}
                  </p>
                )}
                <div className="flex flex-wrap gap-2.5">
                  <Pill disabled={disabled || !dirty} onClick={() => void save()}>
                    {saving ? 'Saving…' : dirty ? 'Save design' : 'Saved'}
                  </Pill>
                  {dirty && (
                    <Pill tone="ghost" disabled={disabled} onClick={() => restore(false)}>Undo changes</Pill>
                  )}
                  <Pill tone="ghost" disabled={disabled} onClick={() => restore(true)}>Reset to standard</Pill>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  )
}
