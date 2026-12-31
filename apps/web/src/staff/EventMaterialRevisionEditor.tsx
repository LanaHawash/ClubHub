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

import { Plus, X } from 'lucide-react'
import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { WindowButton, WindowFoot } from '../components/WindowParts'
import { AdminField, AdminMessage, Choice, Pill, Switch } from './ClubAdminUI'


type Props = {
  accessToken: string
  event: ManagementEvent
  revision?: EventRevisionRecord
  onSaved: (revision: EventRevisionRecord, send: boolean) => void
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

  async function save(send: boolean) {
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
            'This change was updated elsewhere. Close this window and open it again.',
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

      onSaved(result, send)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to save this change.',
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const input = cx(adminInput, 'w-full min-w-0')
  // Times kept with seconds would otherwise be refused by the time box.
  const step = (value: string) =>
    value.length === 16 || value === '' || value.endsWith(':00') ? 60 : 1

  return (
    <form
      onSubmit={ev => {
        ev.preventDefault()
        void save(true)
      }}
    >
      {unavailable && (
        <AdminMessage failed className="mb-4">
          This change can no longer be edited. Close this window and open it again.
        </AdminMessage>
      )}

      <fieldset disabled={busy || unavailable} className="min-w-0">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <AdminField label="Starts">
            <input
              type="datetime-local"
              step={step(form.startsAt)}
              className={input}
              required
              value={form.startsAt}
              onChange={ev => set('startsAt', ev.target.value)}
            />
          </AdminField>
          <AdminField label="Ends" optional>
            <input
              type="datetime-local"
              step={step(form.endsAt)}
              className={input}
              value={form.endsAt}
              onChange={ev => set('endsAt', ev.target.value)}
            />
          </AdminField>
          <AdminField label={form.deliveryMode === 'ONLINE' ? 'Platform' : 'Place'}>
            <input
              className={input}
              required
              maxLength={255}
              value={form.location}
              onChange={ev => set('location', ev.target.value)}
            />
          </AdminField>
          {event.registrationOpen && (
            <>
              <AdminField label="Seats">
                <input
                  type="number"
                  min={1}
                  max={2147483647}
                  step={1}
                  placeholder="No limit"
                  className={input}
                  value={form.capacity}
                  onChange={ev => set('capacity', ev.target.value)}
                />
              </AdminField>
              <AdminField label="Registration closes">
                <input
                  type="datetime-local"
                  step={step(form.registrationDeadlineAt)}
                  className={input}
                  required
                  value={form.registrationDeadlineAt}
                  onChange={ev => set('registrationDeadlineAt', ev.target.value)}
                />
              </AdminField>
            </>
          )}
        </div>

        {event.registrationOpen && (
          <>
            <div role="group" aria-label="How it happens" className="mt-4 flex flex-wrap gap-2">
              {([['IN_PERSON', 'In person'], ['ONLINE', 'Online']] as [EventDeliveryMode, string][])
                .map(([mode, label]) => (
                  <Choice
                    key={mode}
                    active={form.deliveryMode === mode}
                    onClick={() => set('deliveryMode', mode)}
                  >
                    {label}
                  </Choice>
                ))}
            </div>
            <div className="mt-2">
              <Switch
                checked={form.issuesCertificate}
                onChange={checked => set('issuesCertificate', checked)}
              >
                Gives certificates
              </Switch>
            </div>
          </>
        )}

        <p className="mt-2 font-semibold">Co-hosts</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {form.collaboratingClubIds.map(id => (
            <span
              key={id}
              className="inline-flex max-w-full items-center rounded-full bg-lilac pl-4 pr-0.5 text-sm font-semibold text-plum"
            >
              <span className="min-w-0 break-words">{clubName(id)}</span>
              <button
                type="button"
                aria-label={`Remove ${clubName(id)}`}
                className="grid size-10 shrink-0 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-rose"
                onClick={() => set(
                  'collaboratingClubIds',
                  form.collaboratingClubIds.filter(value => value !== id),
                )}
              >
                <X size={14} />
              </button>
            </span>
          ))}
          {form.collaboratingClubIds.length === 0 && (
            <span className="text-ink-2">Only your club</span>
          )}
        </div>
        {clubLoading && <p role="status" className="mt-2 text-sm text-ink-2">Loading clubs…</p>}
        {clubError && <p role="alert" className="mt-2 text-sm text-[#6e1630]">{clubError}</p>}
        {!clubLoading && !clubError && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <select
              aria-label="Add a co-host"
              className={cx(adminInput, 'min-w-0 flex-[1_1_200px]')}
              value={selectedClub}
              onChange={ev => setSelectedClub(ev.target.value)}
            >
              <option value="">Choose a club</option>
              {availableClubs.map(club => (
                <option key={club.id} value={club.id}>{club.name}</option>
              ))}
            </select>
            <Pill
              tone="ghost"
              disabled={!selectedClub || form.collaboratingClubIds.length >= 100}
              onClick={addClub}
            >
              <Plus size={14} aria-hidden="true" /> Add
            </Pill>
          </div>
        )}
      </fieldset>

      <p className="mt-5 rounded-2xl bg-[#e4ebf7] px-4 py-3 text-[15px]">
        {event.registrationOpen
          ? 'Registration pauses until the change is approved.'
          : 'The event stays as it is until the change is approved.'}
        {form.collaboratingClubIds.length > 0 && ' Every co-host has to agree first.'}
      </p>
      {error && <AdminMessage failed className="mt-4">{error}</AdminMessage>}
      <WindowFoot>
        <WindowButton
          tone="ghost"
          disabled={busy || unavailable}
          onClick={ev => {
            // Uses the same required boxes as sending.
            if (ev.currentTarget.form?.reportValidity()) void save(false)
          }}
        >
          Save for later
        </WindowButton>
        <WindowButton type="submit" disabled={busy || unavailable}>
          {busy ? 'Saving…' : 'Send for approval'}
        </WindowButton>
      </WindowFoot>
    </form>
  )
}
