import {
  useRef,
  useState,
} from 'react'

import {
  updatePublishedEventMinor,
  uploadEventImage,
  EventApiError,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import {
  Btn,
  Field,
  Panel,
} from './EventAdminUI'

import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  event: ManagementEvent
  onChanged: (event: ManagementEvent) => void
}

export default function EventMinorEditPanel({
  accessToken,
  event,
  onChanged,
}: Props) {
  const [editing, setEditing] = useState(false)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')

  const [version, setVersion] = useState<{
    revision: number
    updatedAt: string
  } | null>(null)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const lock = useRef(false)

  const available =
    event.managementRole === 'ORGANIZER' &&
    event.status === 'PUBLISHED' &&
    !event.legacyHistorical &&
    !event.registrationFrozenAt

  const stale =
    version !== null &&
    (
      version.revision !== event.revision ||
      version.updatedAt !== event.updatedAt
    )

  function beginEditing() {
    setTitle(event.title)
    setDescription(event.description ?? '')
    setImageUrl(event.imageUrl ?? '')

    setVersion({
      revision: event.revision,
      updatedAt: event.updatedAt,
    })

    setError('')
    setSuccess('')
    setEditing(true)
  }

  async function uploadImage(file: File) {
    if (
      lock.current ||
      !available ||
      stale
    ) return

    lock.current = true
    setBusy(true)
    setError('')

    try {
      const result = await uploadEventImage(
        accessToken,
        event.clubId,
        file,
      )

      setImageUrl(result.url)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to upload image.',
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function save() {
    if (
      lock.current ||
      !available ||
      !version ||
      stale
    ) return

    const cleanTitle = title.trim()
    const cleanDescription = description.trim()

    if (
      cleanTitle.length < 3 ||
      cleanTitle.length > 70
    ) {
      setError(
        'Title must contain 3–70 characters.',
      )
      return
    }

    if (
      cleanDescription.length < 20 ||
      description.length > 10000
    ) {
      setError(
        'Description must contain 20–10000 characters.',
      )
      return
    }

    lock.current = true
    setBusy(true)
    setError('')
    setSuccess('')

    try {
      const updated =
        await updatePublishedEventMinor(
          accessToken,
          event.id,
          {
            expectedRevision: version.revision,
            expectedUpdatedAt: version.updatedAt,

            title: cleanTitle,
            description: cleanDescription,
            imageUrl: imageUrl.trim() || null,
          },
        )

      onChanged(updated)

      setEditing(false)
      setVersion(null)

      setSuccess(
        'Event details updated successfully. No new approval is required.',
      )
    } catch (cause) {
      setError(
        cause instanceof EventApiError &&
        cause.status === 409
          ? 'The event changed elsewhere. Reload the latest details before saving.'
          : cause instanceof Error
            ? cause.message
            : 'Unable to update event.',
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Panel
      title="Minor event edits"
      className="mt-6"
      action={
        !editing && available && (
          <Btn
            size="sm"
            v="ghost"
            onClick={beginEditing}
          >
            Edit details
          </Btn>
        )
      }
    >
      <p className="text-sm text-ink-2">
        Update the title, description or cover
        image without starting a new approval
        workflow.
      </p>

      {!available && (
        <p className="mt-3 rounded-xl bg-butter/40 p-3 text-sm">
          Minor editing is currently unavailable.
        </p>
      )}

      {success && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-mint/40 p-3 text-sm"
        >
          {success}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {error}
        </p>
      )}

      {editing && (
        <form
          className="mt-5 space-y-4"
          onSubmit={ev => {
            ev.preventDefault()
            void save()
          }}
        >
          {stale && (
            <div className="rounded-xl bg-butter/40 p-3">
              <p className="text-sm">
                This event has changed since
                you started editing.
              </p>

              <Btn
                size="sm"
                v="ghost"
                className="mt-2"
                disabled={busy}
                onClick={beginEditing}
              >
                Reload latest details
              </Btn>
            </div>
          )}

          <Field
            label="Event title"
            hint={`${title.length}/70`}
          >
            <input
              className={inputCls}
              value={title}
              maxLength={70}
              required
              disabled={busy || !available || stale}
              onChange={ev =>
                setTitle(ev.target.value)
              }
            />
          </Field>

          <Field
            label="Description"
            hint={`${description.length}/10000`}
          >
            <textarea
              className={`${inputCls} min-h-36 resize-y`}
              value={description}
              maxLength={10000}
              required
              disabled={busy || !available || stale}
              onChange={ev =>
                setDescription(ev.target.value)
              }
            />
          </Field>

          <Field label="Cover image URL">
            <input
              className={inputCls}
              value={imageUrl}
              maxLength={2048}
              disabled={busy || !available || stale}
              onChange={ev =>
                setImageUrl(ev.target.value)
              }
            />
          </Field>

          <Field label="Upload a new cover image">
            <input
              type="file"
              accept="image/*"
              className={inputCls}
              disabled={busy || !available || stale}
              onChange={ev => {
                const file = ev.target.files?.[0]

                if (file) {
                  void uploadImage(file)
                }
              }}
            />
          </Field>

          {imageUrl && (
            <>
              <img
                src={imageUrl}
                alt="Event cover preview"
                className="max-h-56 w-full rounded-2xl object-cover"
              />

              <Btn
                size="sm"
                v="ghost"
                disabled={busy || !available || stale}
                onClick={() => setImageUrl('')}
              >
                Remove image
              </Btn>
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <Btn
              type="submit"
              disabled={busy || stale || !available}
            >
              {busy ? 'Working…' : 'Save changes'}
            </Btn>

            <Btn
              v="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false)
                setVersion(null)
                setError('')
              }}
            >
              Cancel editing
            </Btn>
          </div>
        </form>
      )}
    </Panel>
  )
}