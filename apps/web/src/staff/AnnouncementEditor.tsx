import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_CATEGORY_LABELS,
} from '../api/announcements.types'

import type {
  AnnouncementCategory,
  AnnouncementDraftInput,
  AnnouncementDraftUpdate,
  AnnouncementPriority,
  ManagedAnnouncement,
} from '../api/announcements.types'

import {
  safeAnnouncementLink,
} from '../api/announcements'

import {
  useAnnouncementAcademicOptions,
} from '../hooks/useAnnouncements'

import {
  Field,
  Panel,
} from './EventAdminUI'

type Props = {
  announcement: ManagedAnnouncement | null
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (
    input: AnnouncementDraftInput | AnnouncementDraftUpdate,
  ) => Promise<void>
}

const controlClass =
  'w-full rounded-xl border border-ink/15 bg-paper px-3 py-2.5 text-sm text-ink outline-none focus:border-plum focus:ring-2 focus:ring-plum/20'

const primaryClass =
  'rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-plum disabled:cursor-not-allowed disabled:opacity-50'

const secondaryClass =
  'rounded-full border border-ink/15 px-5 py-2.5 text-sm font-semibold hover:bg-paper-2 disabled:opacity-50'

function toLocalDateTime(
  value: string | null | undefined,
): string {
  if (!value) return ''

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return ''
  }

  const local = new Date(
    date.getTime() -
      date.getTimezoneOffset() * 60_000,
  )

  return local.toISOString().slice(0, 16)
}

function toggleValue<T>(
  values: T[],
  value: T,
): T[] {
  return values.includes(value)
    ? values.filter(item => item !== value)
    : [...values, value]
}

export default function AnnouncementEditor({
  announcement,
  busy,
  error,
  onCancel,
  onSave,
}: Props) {
  const [title, setTitle] = useState(
    announcement?.title ?? '',
  )

  const [content, setContent] = useState(
    announcement?.content ?? '',
  )

  const [category, setCategory] =
    useState<AnnouncementCategory>(
      announcement?.category ?? 'GENERAL',
    )

  const [priority, setPriority] =
    useState<AnnouncementPriority>(
      announcement?.priority ?? 'NORMAL',
    )

  const [linkUrl, setLinkUrl] = useState(
    announcement?.linkUrl ?? '',
  )

  const [displayUntil, setDisplayUntil] =
    useState(
      toLocalDateTime(announcement?.displayUntil),
    )

 const expirationChanged =
  displayUntil !== toLocalDateTime(
    announcement?.displayUntil,
  )

  const [targetAll, setTargetAll] = useState(
    announcement?.targetAll ?? true,
  )

  const [facultyIds, setFacultyIds] = useState(
    announcement?.faculties.map(item => item.id) ?? [],
  )

  const [majorIds, setMajorIds] = useState(
    announcement?.majors.map(item => item.id) ?? [],
  )

  const [validationError, setValidationError] =
    useState<string | null>(null)

  const submitting = useRef(false)

  const academics =
    useAnnouncementAcademicOptions(!targetAll)

 function selectAllStudents() {
  setTargetAll(true)
  setFacultyIds([])
  setMajorIds([])
}

  function selectSpecificAudience() {
    setTargetAll(false)
  }

  async function handleSubmit(
  event: FormEvent<HTMLFormElement>,
) {
  event.preventDefault()

  if (busy || submitting.current) return

  setValidationError(null)

  const normalizedTitle = title.trim()
  const normalizedContent = content.trim()

  if (
    !normalizedTitle ||
    normalizedTitle.length > 200
  ) {
    setValidationError(
      'Enter a title between 1 and 200 characters.',
    )
    return
  }

  if (
    !normalizedContent ||
    normalizedContent.length > 10_000
  ) {
    setValidationError(
      'Enter announcement content between 1 and 10,000 characters.',
    )
    return
  }

  if (
    title.includes('\u0000') ||
    content.includes('\u0000')
  ) {
    setValidationError(
      'Announcement text contains an invalid character.',
    )
    return
  }

  const normalizedLink = linkUrl.trim()
    ? safeAnnouncementLink(linkUrl)
    : null

  if (linkUrl.trim() && !normalizedLink) {
    setValidationError(
      'Enter a valid HTTP or HTTPS link without embedded credentials.',
    )
    return
  }

  if (
    !targetAll &&
    facultyIds.length === 0 &&
    majorIds.length === 0
  ) {
    setValidationError(
      'Select at least one faculty or major.',
    )
    return
  }

  if (
    facultyIds.length > 500 ||
    majorIds.length > 500
  ) {
    setValidationError(
      'You may select up to 500 faculties and 500 majors.',
    )
    return
  }

  const input: AnnouncementDraftUpdate = {
    title: normalizedTitle,
    content: normalizedContent,
    category,
    priority,
    linkUrl: normalizedLink,
    targetAll,
    facultyIds: targetAll ? [] : facultyIds,
    majorIds: targetAll ? [] : majorIds,
  }

  // Preserve the original timestamp exactly when
  // the final displayed expiration is unchanged.
  if (!announcement || expirationChanged) {
    if (!displayUntil) {
      input.displayUntil = null
    } else {
      const date = new Date(displayUntil)

      if (
        !Number.isFinite(date.getTime()) ||
        date.getTime() <= Date.now()
      ) {
        setValidationError(
          'The display-until date must be in the future.',
        )
        return
      }

      if (
        toLocalDateTime(date.toISOString()) !==
        displayUntil
      ) {
        setValidationError(
          'Choose a valid local date and time. This time does not exist in your timezone.',
        )
        return
      }

      input.displayUntil = date.toISOString()
    }
  }

  if (announcement) {
    // Compare normalized outgoing values against
    // the original draft, not raw editor input.

    if (
      normalizedTitle === announcement.title.trim()
    ) {
      delete input.title
    }

    if (
      normalizedContent === announcement.content.trim()
    ) {
      delete input.content
    }

    if (category === announcement.category) {
      delete input.category
    }

    if (priority === announcement.priority) {
      delete input.priority
    }

    const originalLink = announcement.linkUrl

    const normalizedOriginalLink = originalLink
      ? safeAnnouncementLink(originalLink) ?? originalLink
      : null

    if (
      normalizedLink === normalizedOriginalLink
    ) {
      delete input.linkUrl
    }

    // Omit equivalent expiration timestamps even
    // if their serialized representations differ.
    if (input.displayUntil !== undefined) {
      const originalExpiration =
        announcement.displayUntil

      if (
        input.displayUntil === null &&
        originalExpiration === null
      ) {
        delete input.displayUntil
      } else if (
        input.displayUntil !== null &&
        originalExpiration !== null &&
        new Date(input.displayUntil).getTime() ===
          new Date(originalExpiration).getTime()
      ) {
        delete input.displayUntil
      }
    }

    const sameSet = (
      left: string[],
      right: string[],
    ) =>
      left.length === right.length &&
      left.every(value => right.includes(value))

    // Treat audience mode and academic selections
    // as one coherent update.
    if (
      targetAll === announcement.targetAll &&
      sameSet(
        facultyIds,
        announcement.faculties.map(item => item.id),
      ) &&
      sameSet(
        majorIds,
        announcement.majors.map(item => item.id),
      )
    ) {
      delete input.targetAll
      delete input.facultyIds
      delete input.majorIds
    }
  }

  submitting.current = true

  try {
    await onSave(input)
  } finally {
    submitting.current = false
  }
}

  return (
    <Panel
      title={
        announcement
          ? 'Edit announcement draft'
          : 'New announcement'
      }
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <fieldset
          disabled={busy}
          className="min-w-0 space-y-6"
        >
          <Field
            label="Title"
            hint={`${title.length}/200 characters`}
          >
            <input
              required
              maxLength={200}
              value={title}
              onChange={event =>
                setTitle(event.target.value)
              }
              className={controlClass}
            />
          </Field>

          <Field
            label="Announcement content"
            hint={`${content.length}/10000 characters`}
          >
            <textarea
              required
              rows={7}
              maxLength={10_000}
              value={content}
              onChange={event =>
                setContent(event.target.value)
              }
              className={`${controlClass} resize-y`}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              <select
                value={category}
                onChange={event =>
                  setCategory(
                    event.target.value as AnnouncementCategory,
                  )
                }
                className={controlClass}
              >
                {ANNOUNCEMENT_CATEGORIES.map(item => (
                  <option key={item} value={item}>
                    {ANNOUNCEMENT_CATEGORY_LABELS[item]}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Priority">
              <select
                value={priority}
                onChange={event =>
                  setPriority(
                    event.target.value as AnnouncementPriority,
                  )
                }
                className={controlClass}
              >
                <option value="NORMAL">
                  Normal
                </option>

                <option value="IMPORTANT">
                  Important
                </option>
              </select>
            </Field>
          </div>

          <Field
            label="External link (optional)"
            hint="Only HTTP and HTTPS links are supported."
          >
            <input
              type="url"
              maxLength={2048}
              value={linkUrl}
              onChange={event =>
                setLinkUrl(event.target.value)
              }
              placeholder="https://"
              className={controlClass}
            />
          </Field>

          <Field
            label="Display until (optional)"
            hint="Local date and time. Leave empty to display until withdrawn."
          >
            <input
  type="datetime-local"
  value={displayUntil}
  onChange={event =>
    setDisplayUntil(event.target.value)
  }
  className={controlClass}
/>
          </Field>

          {announcement?.displayUntil &&
            !expirationChanged &&
            new Date(
              announcement.displayUntil,
            ).getTime() <= Date.now() && (
              <p className="rounded-xl bg-butter/50 p-3 text-sm">
                This draft has an expired display date.
                Change or clear the date before publishing.
              </p>
            )}

          <fieldset className="min-w-0 space-y-4 rounded-2xl border border-ink/10 p-4">
            <legend className="px-2 text-sm font-semibold">
              Audience
            </legend>

           <p className="rounded-xl bg-butter/40 p-3 text-sm text-ink">
  Audience selection personalizes announcements
  for signed-in students according to their
  academic affiliations. Visitors, supervisors
  and Deanship can see all active published
  announcements. Do not include confidential
  or personal information.
</p>

          <label className="flex items-center gap-3 text-sm">
  <input
    type="radio"
    name="announcement-audience"
    checked={targetAll}
    onChange={selectAllStudents}
  />

  All students
</label>

<label className="flex items-center gap-3 text-sm">
  <input
    type="radio"
    name="announcement-audience"
    checked={!targetAll}
    onChange={selectSpecificAudience}
  />

  Selected faculties and majors
</label>

            {!targetAll && (
              <div className="space-y-5">
                {academics.loading && (
                  <p role="status" className="text-sm text-ink-2">
                    Loading faculties and majors…
                  </p>
                )}

                {academics.error && (
                  <div role="alert" className="space-y-2 text-sm">
                    <p>{academics.error}</p>

                    <button
                      type="button"
                      onClick={academics.refresh}
                      className={secondaryClass}
                    >
                      Retry academic options
                    </button>
                  </div>
                )}

                {academics.data && (
                  <div className="space-y-3">
                    <p className="text-sm font-semibold">
                      Faculties and majors
                    </p>

                    <p className="text-xs text-ink-2">
                    Students match any selected faculty or major.
                    Matching multiple selections does not duplicate
                    an announcement.
                    </p>

                    <div className="max-h-80 space-y-3 overflow-y-auto rounded-xl border border-ink/10 p-3">
                      {academics.data.map(faculty => (
                        <fieldset
                          key={faculty.id}
                          className="space-y-2 border-b border-ink/10 pb-3 last:border-b-0"
                        >
                          <legend className="sr-only">
                            {faculty.name}
                          </legend>

                          <label className="flex items-start gap-3 text-sm font-semibold">
                            <input
                              type="checkbox"
                              checked={facultyIds.includes(
                                faculty.id,
                              )}
                              onChange={() =>
                                setFacultyIds(previous =>
                                  toggleValue(
                                    previous,
                                    faculty.id,
                                  ),
                                )
                              }
                            />

                            {faculty.name}
                          </label>

                          <div className="space-y-2 pl-6">
                            {faculty.majors.map(major => (
                              <label
                                key={major.id}
                                className="flex items-start gap-3 text-sm"
                              >
                                <input
                                  type="checkbox"
                                  checked={majorIds.includes(
                                    major.id,
                                  )}
                                  onChange={() =>
                                    setMajorIds(previous =>
                                      toggleValue(
                                        previous,
                                        major.id,
                                      ),
                                    )
                                  }
                                />

                                {major.name}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                  </div>
                )}

               <p className="text-xs text-ink-2">
                {facultyIds.length} faculties ·{' '}
                {majorIds.length} majors selected
                </p>
              </div>
            )}
          </fieldset>
        </fieldset>

        {(validationError || error) && (
          <p
            role="alert"
            className="break-words rounded-xl border border-rose/30 bg-rose/10 p-3 text-sm text-ink"
          >
            {validationError || error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={secondaryClass}
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={busy}
            className={primaryClass}
          >
            {busy ? 'Saving…' : 'Save draft'}
          </button>
        </div>
      </form>
    </Panel>
  )
}