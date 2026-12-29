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

import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminDialog, AdminField, AdminMessage, Pill } from './ClubAdminUI'


type Props = {
  accessToken: string
  event: ManagementEvent
  open: boolean
  onClose: () => void
  onChanged: (event: ManagementEvent) => void
}

/** Name, description and photo. These change right away, without approval. */
export default function EventMinorEditPanel({
  accessToken,
  event,
  open,
  onClose,
  onChanged,
}: Props) {

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')

  const [version, setVersion] = useState<{
    revision: number
    updatedAt: string
  } | null>(null)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const lock = useRef(false)
  const picker = useRef<HTMLInputElement>(null)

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
      onClose()

      setVersion(null)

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

  // Start from the saved details each time, but keep unsaved text after closing.
  if (open && available && !version) beginEditing()

  const input = cx(adminInput, 'w-full min-w-0')
  const disabled = busy || !available || stale

  return (
    <AdminDialog open={open} title="Edit event" onClose={onClose}>
      {!available ? (
        <p role="status" className="text-lg">This event cannot be edited now.</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={ev => {
            ev.preventDefault()
            void save()
          }}
        >
          {stale && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-butter px-4 py-3">
              <p className="min-w-0 flex-1 font-semibold">This event was updated while you were editing.</p>
              <Pill tone="ghost" disabled={busy} onClick={beginEditing}>Load the latest</Pill>
            </div>
          )}
          <AdminField label="Name" hint={`${title.length} of 70`}>
            <input
              className={input}
              value={title}
              maxLength={70}
              required
              disabled={disabled}
              onChange={ev => setTitle(ev.target.value)}
            />
          </AdminField>
          <AdminField label="Description" hint={`${description.length} of 10000`}>
            <textarea
              className={cx(input, 'min-h-36 resize-y py-3')}
              value={description}
              maxLength={10000}
              required
              disabled={disabled}
              onChange={ev => setDescription(ev.target.value)}
            />
          </AdminField>
          <div>
            <p className="mb-1.5 font-semibold">Photo</p>
            {imageUrl && (
              <img
                src={imageUrl}
                alt="Event photo"
                className="mb-3 max-h-52 w-full rounded-[18px] object-cover"
              />
            )}
            <input
              ref={picker}
              type="file"
              accept="image/*"
              aria-label="Choose a photo"
              className="hidden"
              onChange={ev => {
                const file = ev.target.files?.[0]
                if (file) void uploadImage(file)
                ev.target.value = ''
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Pill tone="ghost" disabled={disabled} onClick={() => picker.current?.click()}>
                {imageUrl ? 'Change photo' : 'Add a photo'}
              </Pill>
              {imageUrl && (
                <Pill tone="ghost" disabled={disabled} onClick={() => setImageUrl('')}>Remove photo</Pill>
              )}
            </div>
          </div>
          <AdminField label="Or paste a photo link" optional>
            <input
              className={input}
              value={imageUrl}
              maxLength={2048}
              disabled={disabled}
              onChange={ev => setImageUrl(ev.target.value)}
            />
          </AdminField>
          {error && <AdminMessage failed>{error}</AdminMessage>}
          <div className="flex flex-wrap gap-2.5">
            <Pill type="submit" disabled={disabled}>{busy ? 'Working…' : 'Save'}</Pill>
            <Pill
              tone="ghost"
              disabled={busy}
              onClick={() => {
                setVersion(null)
                setError('')
                onClose()
              }}
            >
              Cancel
            </Pill>
          </div>
        </form>
      )}
    </AdminDialog>
  )
}
