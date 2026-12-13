import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  createEventRevision,
  updateEventRevision,
  getEventRevision,
} from '../api/events'

import type {
  ManagementEvent,
  EventClubSummary,
  EventDeliveryMode,
} from '../api/events.types'

import type {
  EventRevisionRecord,
} from '../api/eventRevisions.types'

import {
  createMaterialRevisionForm,
  toMaterialRevisionInput,
} from '../utils/eventMaterialRevisionForm'

import type {
  MaterialRevisionForm,
} from '../utils/eventMaterialRevisionForm'

import {
  Btn,
  Field,
} from './EventAdminUI'

import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  event: ManagementEvent
  revision?: EventRevisionRecord
  onSaved: (revision: EventRevisionRecord) => void
  onClose: () => void
}

type ClubDirectoryPage = {
  data: EventClubSummary[]
  meta: {
    totalPages: number
  }
}

export default function EventMaterialRevisionEditor({
  accessToken,
  event,
  revision,
  onSaved,
  onClose,
}: Props) {
  const [form, setForm] = useState(
    () => createMaterialRevisionForm(
      event,
      revision,
    ),
  )

  const [clubs, setClubs] =
    useState<EventClubSummary[]>([])

  const [clubLoading, setClubLoading] =
    useState(true)

  const [clubError, setClubError] =
    useState('')

  const [selectedClub, setSelectedClub] =
    useState('')

  const [busy, setBusy] =
    useState(false)

  const [error, setError] =
    useState('')

  const lock = useRef(false)

  const unavailable =
    event.status !== 'PUBLISHED' ||
    event.managementRole !== 'ORGANIZER' ||
    event.legacyHistorical ||
    !!event.registrationFrozenAt ||
    form.baseRevision !== event.revision ||
    (
      revision !== undefined &&
      revision.state !== 'DRAFT'
    )

  useEffect(() => {
    const controller = new AbortController()

    async function loadClubs() {
      try {
        const collected: EventClubSummary[] = []

        let page = 1

        while (!controller.signal.aborted) {
          const response = await fetch(
            `/api/clubs?page=${page}&limit=100`,
            {
              signal: controller.signal,
              cache: 'no-store',
            },
          )

          if (!response.ok) {
            throw new Error(
              'Unable to load collaborating clubs.',
            )
          }

          const result =
            await response.json() as ClubDirectoryPage

          collected.push(...result.data)

          if (page >= result.meta.totalPages) {
            break
          }

          page++
        }

        if (!controller.signal.aborted) {
          setClubs(
            [...new Map(
              collected.map(club => [
                club.id,
                club,
              ]),
            ).values()].sort(
              (a, b) =>
                a.name.localeCompare(b.name),
            ),
          )
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setClubError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load clubs.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setClubLoading(false)
        }
      }
    }

    void loadClubs()

    return () => controller.abort()
  }, [])

  function set<K extends keyof MaterialRevisionForm>(
    key: K,
    value: MaterialRevisionForm[K],
  ) {
    setForm(previous => ({
      ...previous,
      [key]: value,
    }))
  }

  function clubName(id: string) {
    return (
      clubs.find(club => club.id === id)?.name ??
      event.collaborators.find(
        item => item.clubId === id,
      )?.club.name ??
      id
    )
  }

  const availableClubs = clubs.filter(
    club =>
      club.id !== event.clubId &&
      club.status !== 'ARCHIVED' &&
      !form.collaboratingClubIds.includes(
        club.id,
      ),
  )

  function addClub() {
    if (
      !selectedClub ||
      form.collaboratingClubIds.includes(
        selectedClub,
      )
    ) return

    set(
      'collaboratingClubIds',
      [
        ...form.collaboratingClubIds,
        selectedClub,
      ],
    )

    setSelectedClub('')
  }

  async function save() {
    if (lock.current || unavailable) {
      return
    }

    setError('')

    lock.current = true
    setBusy(true)

    try {
      const input = toMaterialRevisionInput(
        form,
        event,
      )

      if (revision) {
        const latest = await getEventRevision(
          accessToken,
          event.id,
          revision.id,
        )

        if (
          latest.access !== 'PRIMARY_ADMIN' ||
          latest.revision.state !== 'DRAFT' ||
          latest.revision.updatedAt !==
            revision.updatedAt ||
          latest.event.revision !==
            form.baseRevision
        ) {
          throw new Error(
            'This revision changed elsewhere. Close the editor and reopen the latest draft.',
          )
        }
      }

      const result = revision
        ? await updateEventRevision(
            accessToken,
            event.id,
            revision.id,
            input,
          )
        : await createEventRevision(
            accessToken,
            event.id,
            input,
          )

      onSaved(result)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save revision.',
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <form
      className="mt-4 space-y-5 rounded-2xl bg-paper p-4"
      onSubmit={ev => {
        ev.preventDefault()
        void save()
      }}
    >
      <div>
        <h3 className="font-display text-2xl">
          {revision
            ? 'Edit revision draft'
            : 'Propose material changes'}
        </h3>

        <p className="mt-2 text-sm text-ink-2">
          All dates and times use Palestine local
          time. The currently published event
          remains unchanged until approval.
        </p>
      </div>

      {unavailable && (
        <p role="alert" className="text-sm text-rose">
          This revision can no longer be edited.
          Reload the latest information.
        </p>
      )}

      <fieldset
        disabled={busy || unavailable}
        className="min-w-0 space-y-5"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proposed start">
            <input
              type="datetime-local"
              step={1}
              className={inputCls}
              required
              value={form.startsAt}
              onChange={ev =>
                set('startsAt', ev.target.value)
              }
            />
          </Field>

          <Field label="Proposed end (optional)">
            <input
              type="datetime-local"
              step={1}
              className={inputCls}
              value={form.endsAt}
              onChange={ev =>
                set('endsAt', ev.target.value)
              }
            />
          </Field>

          <Field label="Delivery mode">
            <select
              className={inputCls}
              value={form.deliveryMode}
              onChange={ev =>
                set(
                  'deliveryMode',
                  ev.target.value as EventDeliveryMode,
                )
              }
            >
              <option value="IN_PERSON">
                In person
              </option>

              {event.registrationOpen && (
                <option value="ONLINE">
                  Online
                </option>
              )}
            </select>
          </Field>

          <Field
            label={
              form.deliveryMode === 'ONLINE'
                ? 'Online platform'
                : 'Location'
            }
          >
            <input
              className={inputCls}
              required
              maxLength={255}
              value={form.location}
              onChange={ev =>
                set('location', ev.target.value)
              }
            />
          </Field>

          {event.registrationOpen && (
            <>
              <Field label="Registration deadline">
                <input
                  type="datetime-local"
                  step={1}
                  className={inputCls}
                  required
                  value={form.registrationDeadlineAt}
                  onChange={ev =>
                    set(
                      'registrationDeadlineAt',
                      ev.target.value,
                    )
                  }
                />
              </Field>

              <Field
                label="Attendee capacity"
                hint="Leave empty for unlimited seats."
              >
                <input
                  type="number"
                  min={1}
                  max={2147483647}
                  step={1}
                  className={inputCls}
                  value={form.capacity}
                  onChange={ev =>
                    set('capacity', ev.target.value)
                  }
                />
              </Field>
            </>
          )}
        </div>

        {event.registrationOpen && (
          <label className="flex items-center gap-3 rounded-xl bg-card p-4">
            <input
              type="checkbox"
              checked={form.issuesCertificate}
              onChange={ev =>
                set(
                  'issuesCertificate',
                  ev.target.checked,
                )
              }
            />

            <span className="text-sm font-semibold">
              Issues attendance certificates
            </span>
          </label>
        )}

        <div>
          <h4 className="font-semibold">
            Proposed collaborating clubs
          </h4>

          <p className="mt-1 text-sm text-ink-2">
            Every club included in the revised
            proposal must accept it.
          </p>

          <div className="mt-3 space-y-2">
            {form.collaboratingClubIds.length === 0 && (
              <p className="text-sm text-ink-2">
                No collaborating clubs selected.
              </p>
            )}

            {form.collaboratingClubIds.map(id => (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-3"
              >
                <span className="break-all text-sm font-semibold">
                  {clubName(id)}
                </span>

                <Btn
                  size="sm"
                  v="ghost"
                  onClick={() =>
                    set(
                      'collaboratingClubIds',
                      form.collaboratingClubIds.filter(
                        value => value !== id,
                      ),
                    )
                  }
                >
                  Remove
                </Btn>
              </div>
            ))}
          </div>

          {clubLoading && (
            <p className="mt-3 text-sm">
              Loading clubs…
            </p>
          )}

          {clubError && (
            <p role="alert" className="mt-3 text-sm text-rose">
              {clubError}
            </p>
          )}

          {!clubLoading && !clubError && (
            <div className="mt-3 flex flex-wrap gap-2">
              <select
                aria-label="Add collaborating club"
                className={`${inputCls} min-w-48 flex-1`}
                value={selectedClub}
                onChange={ev =>
                  setSelectedClub(ev.target.value)
                }
              >
                <option value="">
                  Select club
                </option>

                {availableClubs.map(club => (
                  <option
                    key={club.id}
                    value={club.id}
                  >
                    {club.name}
                  </option>
                ))}
              </select>

              <Btn
                disabled={
                  !selectedClub ||
                  form.collaboratingClubIds.length >= 100
                }
                onClick={addClub}
              >
                Add club
              </Btn>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-ink/10 bg-card p-4 text-sm">
          <p className="font-semibold">
            Unchanged published configuration
          </p>

          <p className="mt-2 text-ink-2">
            Pricing, category, registration
            requirements and student eligibility
            cannot be changed through a material
            revision.
          </p>
        </div>
      </fieldset>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-soft p-3 text-sm"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Btn
          type="submit"
          disabled={busy || unavailable}
        >
          {busy ? 'Saving…' : 'Save revision draft'}
        </Btn>

        <Btn
          v="ghost"
          disabled={busy}
          onClick={onClose}
        >
          Close editor
        </Btn>
      </div>
    </form>
  )
}