import { useCallback, useEffect, useRef, useState } from 'react'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { Plus, Trash2, Users, X } from 'lucide-react'

import {
  getEventClubs,
  inviteEventClub,
  removeEventClub,
  EventApiError,
} from '../api/events'
import { useConfirmation } from '../components/ConfirmationProvider'
import type {
  EventCollaboration,
  EventClubSummary,
  ManagementEvent,
} from '../api/events.types'

import { Btn, Chip, Panel } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'
import { useRequestState } from '../hooks/useRequestState'

type Props = {
  accessToken: string
  event: ManagementEvent
  inviting: boolean
  onClose: () => void
  onChanged: (event: ManagementEvent) => void
  onRefresh: () => void
}

type ClubDirectoryPage = {
  data: EventClubSummary[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export function CollaborationStatusChip({
  collaboration,
  revision,
}: {
  collaboration: EventCollaboration
  revision: number
}) {
  const status =
    collaboration.status === 'ACCEPTED' &&
    collaboration.acceptedRevision !== revision
      ? 'PENDING'
      : collaboration.status

  const styles = {
    PENDING: 'bg-butter text-ink',
    ACCEPTED: 'bg-mint text-[#16342a]',
    DECLINED: 'bg-rose-soft text-[#6e1630]',
  }

  const labels = {
    PENDING: 'Pending',
    ACCEPTED: 'Accepted',
    DECLINED: 'Declined',
  }

  return (
    <Chip className={styles[status]}>
      {labels[status]}
    </Chip>
  )
}

export default function EventCollaborations({
  accessToken,
  event,
  inviting,
  onClose,
  onChanged,
  onRefresh,
}: Props) {
const confirmAction = useConfirmation()
  const [selectedClubId, setSelectedClubId] =
    useState('')

  const [error, setError] =
    useState('')

  const [busy, setBusy] =
    useState(false)

  const lock = useRef(false)

  const loadProjection = useCallback(
    (signal: AbortSignal) => getEventClubs(accessToken, event.id, signal),
    [accessToken, event.id],
  )
  const projection = useEventAdminResource(
    JSON.stringify([accessToken, event.id, event.revision, event.updatedAt]),
    loadProjection,
    { pollIntervalMs: false },
  )
  const clubsView = projection.data
  const current = clubsView?.revision === event.revision &&
    clubsView.organizer.id === event.clubId
  const collaborators = current ? clubsView.collaborators : []

  const canManage =
    current &&
    event.managementRole === 'ORGANIZER' &&
    event.permissions.canEdit

    const requestKey = JSON.stringify([
  accessToken,
  event.id,
  inviting,
  canManage,
])

const {
  data,
  loading,
  error: directoryError,
  succeed,
  fail,
} = useRequestState<EventClubSummary[]>(
  requestKey,
)

const clubs = data ?? []

const [previousRequestKey, setPreviousRequestKey] =
  useState(requestKey)

if (previousRequestKey !== requestKey) {
  setPreviousRequestKey(requestKey)
  setSelectedClubId('')
}
useEffect(() => {
  if (!inviting || !canManage) {
    return
  }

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
          throw new Error('Unable to load clubs.')
        }

        const result =
          await response.json() as ClubDirectoryPage

        collected.push(...result.data)

        if (page >= result.meta.totalPages) {
          break
        }

        page += 1
      }

      if (!controller.signal.aborted) {
        succeed(
          Array.from(
            new Map(
              collected.map(club => [
                club.id,
                club,
              ]),
            ).values(),
          ),
        )
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        fail(
          cause instanceof Error
            ? cause.message
            : 'Unable to load clubs.',
        )
      }
    }
  }

  void loadClubs()

  return () => controller.abort()
}, [
  inviting,
  canManage,
  succeed,
  fail,
])
  const availableClubs = clubs
    .filter(club =>
      club.id !== event.clubId &&
      !collaborators.some(
        item => item.clubId === club.id,
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name))

  async function changeCollaboration(
    action: 'invite' | 'remove',
    clubId: string,
  ) {
    if (!canManage || lock.current || !clubId) {
      return
    }

    lock.current = true
    setBusy(true)
    setError('')

    try {
      const updated =
        action === 'invite'
          ? await inviteEventClub(
              accessToken,
              event.id,
              clubId,
              event.revision,
            )
          : await removeEventClub(
              accessToken,
              event.id,
              clubId,
              event.revision,
            )

      onChanged(updated)
      projection.refresh()
      setSelectedClubId('')
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update collaboration.',
      )

      if (
        cause instanceof EventApiError &&
        cause.status === 409
      ) {
        onRefresh()
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

async function confirmRemoval(
  collaboration: EventCollaboration,
) {
  const confirmed = await confirmAction(`${collaboration.club.name} will no longer host this event with you.`, {
    kind: 'care',
    character: 'stroll',
    title: 'Remove this co-host?',
    points: [['approval', 'The event may need approval again.']],
    cancelLabel: 'Keep them',
    confirmLabel: 'Remove',
    name: collaboration.club.name,
  })

  if (confirmed && !lock.current) {
    void changeCollaboration(
      'remove',
      collaboration.clubId,
    )
  }
}

  if (!current) {
    return (
      <Panel className="mt-6" title="Collaborating clubs">
        {projection.loading ? (
          <p role="status" className="text-sm">Loading clubs…</p>
        ) : (
          <div role="alert" className="text-sm">
            {projection.error || 'The event has changed. Refresh before continuing.'}
            <Btn size="sm" v="ghost" className="ml-2"
              onClick={projection.error ? projection.refresh : onRefresh}>
              Refresh
            </Btn>
          </div>
        )}
      </Panel>
    )
  }

  return (
    <Panel
      className="mt-6"
      title="Collaborating clubs"
    >
      <p className="mb-3 text-sm text-ink-2">
        Organized by {clubsView.organizer.name}
      </p>
      {collaborators.length > 0 && (
        <div className="divide-y divide-ink/10">
          {collaborators.map(item => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                {item.club.logoUrl ? (
                  <img
                    src={item.club.logoUrl}
                    alt=""
                    className="size-11 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lilac/50 text-plum">
                    <Users size={19} />
                  </span>
                )}

                <div className="min-w-0">
                  <p className="font-semibold">
                    {item.club.name}
                  </p>

                  {item.responseNote && (
                    <p className="mt-1 break-words text-sm text-ink-2">
                      {item.responseNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <CollaborationStatusChip
                  collaboration={item}
                  revision={event.revision}
                />

                {canManage &&
                  item.status === 'DECLINED' && (
                    <Btn
                      v="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void changeCollaboration(
                          'invite',
                          item.clubId,
                        )
                      }
                    >
                      Reinvite
                    </Btn>
                  )}

                {canManage && (
                  <Btn
                    v="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      confirmRemoval(item)
                    }
                    aria-label={`Remove ${item.club.name}`}
                  >
                    <Trash2 size={14} />
                  </Btn>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {inviting && canManage && (
        <div className="mt-4 rounded-2xl bg-paper p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="font-semibold">
              Invite a collaborating club
            </p>

            <button
              type="button"
              disabled={busy}
              aria-label="Close invitation form"
              onClick={onClose}
              className="grid size-8 place-items-center rounded-full hover:bg-ink/10"
            >
              <X size={16} />
            </button>
          </div>

          {loading ? (
            <p role="status" className="text-sm text-ink-2">
              Loading clubs…
            </p>
          ) : directoryError ? (
            <p role="alert" className="text-sm text-rose">
              {directoryError}
            </p>
          ) : availableClubs.length === 0 ? (
            <p className="text-sm text-ink-2">
              No additional clubs are available.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Collaborating club"
                className={inputCls + ' min-w-48 flex-1'}
                value={selectedClubId}
                disabled={busy}
                onChange={e =>
                  setSelectedClubId(e.target.value)
                }
              >
                <option value="">
                  Select a club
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
                disabled={busy || !selectedClubId}
                onClick={() =>
                  void changeCollaboration(
                    'invite',
                    selectedClubId,
                  )
                }
              >
                <Plus size={15} />
                {busy ? 'Sending…' : 'Send invitation'}
              </Btn>
            </div>
          )}

          <p className="mt-3 text-xs text-ink-2">
            All collaborating clubs must accept the
            current proposal before it can proceed
            to approval.
          </p>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 text-sm font-medium text-[#6e1630]"
        >
          {error}
        </p>
      )}
    </Panel>
  )
}
