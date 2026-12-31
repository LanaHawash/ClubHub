import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getActiveEventRevision,
  getEventRevision,
  getEventRevisions,
  submitEventRevision,
  withdrawEventRevision,
} from '../api/events'
import { useConfirmation } from '../components/ConfirmationProvider'
import type { ManagementEvent } from '../api/events.types'
import type { EventRevisionRecord } from '../api/eventRevisions.types'
import { useEventAdminResource } from './useEventAdminResource'

type Options = {
  accessToken: string
  event: ManagementEvent
  onChanged: () => void
}

/** Changes to a published event that need approval, and what can be done with them. */
export function useEventRevisions({
  accessToken,
  event,
  onChanged,
}: Options) {
  const confirmAction = useConfirmation()

  const [page, setPage] = useState(1)

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const [busy, setBusy] =
    useState(false)

  const [success, setSuccess] =
    useState('')

  const [actionError, setActionError] =
    useState('')

  const lock = useRef(false)

  const [now, setNow] = useState(
  () => Date.now(),
)

useEffect(() => {
  const timer = window.setInterval(() => {
    setNow(Date.now())
  }, 1000)

  return () => window.clearInterval(timer)
}, [])

  const staff = event.managementRole === 'SUPERVISOR' ||
    event.managementRole === 'DEANSHIP'
  // Only Deanship receives drafts that the staff view must hide.
  const localHistory = event.managementRole === 'DEANSHIP'
  const serverPage = localHistory ? 1 : page
  // Staff review loads its own details. Selecting a row should not reload the list.
  const detailSelection = staff ? null : selectedId
  const load = useCallback(
    async (signal: AbortSignal) => {
      const active = await getActiveEventRevision(
        accessToken,
        event.id,
        signal,
      )

      let history = await getEventRevisions(
        accessToken,
        event.id,
        {
          page: serverPage,
          limit: localHistory ? 100 : 20,
        },
        signal,
      )

      if (localHistory) {
        const pages = Math.ceil(history.total / history.limit)
        if (!Number.isSafeInteger(pages)) throw new Error('Invalid revision count.')
        const revisions = new Map(history.items.map(item => [item.id, item]))
        for (let index = 2; index <= pages; index++) {
          signal.throwIfAborted()
          const batch = await getEventRevisions(
            accessToken, event.id, { page: index, limit: history.limit }, signal,
          )
          if (batch.eventId !== event.id || batch.total !== history.total || batch.page !== index) {
            throw new Error('Revision history changed. Refresh revisions to try again.')
          }
          for (const item of batch.items) revisions.set(item.id, item)
        }
        if (revisions.size !== history.total) {
          throw new Error('Revision history changed. Refresh revisions to try again.')
        }
        const items = [...revisions.values()].filter(item => item.state !== 'DRAFT')
        history = { ...history, items, total: items.length }
      } else if (staff && history.items.some(item => item.state === 'DRAFT')) {
        throw new Error('Revision history is unavailable for this role.')
      }

      const detailId =
        staff ? null : detailSelection ?? active.activeRevision?.id

      const details = detailId
        ? await getEventRevision(
            accessToken,
            event.id,
            detailId,
            signal,
          )
        : null

      if (
        active.eventId !== event.id ||
        history.eventId !== event.id ||
        (
          details &&
          details.event.id !== event.id
        )
      ) {
        throw new Error(
          'Revision information does not match this event.',
        )
      }

      return {
        active: staff && active.activeRevision?.state === 'DRAFT'
          ? { ...active, activeRevision: null }
          : active,
        history,
        details,
      }
    },
    [accessToken, event.id, serverPage, detailSelection, staff, localHistory],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      event.id,
      serverPage,
      detailSelection,
      event.managementRole,
    ]),
    load,
  )

  const active = data?.active.activeRevision
  const detail = data?.details
  const revision = detail?.revision

  const primary =
    event.managementRole === 'ORGANIZER'

  const available =
    primary &&
    event.status === 'PUBLISHED' &&
    !event.legacyHistorical

 const future =
  event.startsAt !== null &&
  new Date(event.startsAt).getTime() > now

  const canCreate =
    available &&
    future &&
    !event.registrationFrozenAt &&
    !!data &&
    data.active.currentRevision === event.revision &&
    !active &&
    !loading &&
    !error

  const canManageRevision =
    available &&
    !error &&
    !loading &&
    detail?.access === 'PRIMARY_ADMIN' &&
    !!revision &&
    revision.id === active?.id &&
    revision.baseRevision === event.revision

  const canEdit =
    canManageRevision &&
    future &&
    !event.registrationFrozenAt &&
    revision?.state === 'DRAFT'

  const canWithdraw =
    canManageRevision &&
    (
      revision?.state === 'DRAFT' ||
      revision?.state === 'AWAITING_COLLABORATORS' ||
      revision?.state === 'PENDING_APPROVAL'
    )

  async function changeRevision(
    action: 'submit' | 'withdraw',
  ) {
    if (
      lock.current ||
      !revision ||
      (
        action === 'submit'
          ? !canEdit
          : !canWithdraw
      )
    ) return

   if (action === 'withdraw') {
  const confirmed = (revision.state === 'DRAFT'
    ? await confirmAction('The event stays as it is.', {
    kind: 'care',
    character: 'dust',
    title: 'Delete this change?',
    cancelLabel: 'Keep it',
    confirmLabel: 'Delete change',
  })
    : await confirmAction('The event stays as it is and registration opens again.', {
    kind: 'ask',
    character: 'stroll',
    title: 'Take this change back?',
    cancelLabel: 'Leave it',
    confirmLabel: 'Take it back',
  }))

  if (!confirmed || lock.current) return
}

lock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest = await getEventRevision(
        accessToken,
        event.id,
        revision.id,
      )

      if (
        latest.access !== 'PRIMARY_ADMIN' ||
        latest.revision.state !== revision.state ||
        latest.revision.updatedAt !== revision.updatedAt ||
        latest.event.status !== 'PUBLISHED' ||
        latest.event.revision !== revision.baseRevision
      ) {
        throw new Error(
          'This change was updated elsewhere. Look at the latest version first.',
        )
      }

      if (action === 'submit') {
        await submitEventRevision(
          accessToken,
          event.id,
          revision.id,
        )

        setSuccess('Your change was sent for approval.')
      } else {
        await withdrawEventRevision(
          accessToken,
          event.id,
          revision.id,
        )

        setSelectedId(null)
        setSuccess('The event stays as it was.')
      }

      onChanged()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update this change.',
      )
    } finally {
      lock.current = false
      setBusy(false)
      refresh()
    }
  }

  /** Called after the change is stored; `send` also asks for approval. */
  async function saved(result: EventRevisionRecord, send: boolean) {
    setSelectedId(result.id)
    setPage(1)
    setActionError('')
    setSuccess('')

    if (!send || lock.current) {
      if (!send) setSuccess('Saved. The event has not changed yet.')
      refresh()
      return
    }

    lock.current = true
    setBusy(true)

    try {
      await submitEventRevision(
        accessToken,
        event.id,
        result.id,
      )

      setSuccess('Your change was sent for approval.')
      onChanged()
    } catch (cause) {
      setActionError(
        'Your change is saved, but it was not sent. ' +
        (cause instanceof Error ? cause.message : 'Try again.'),
      )
    } finally {
      lock.current = false
      setBusy(false)
      refresh()
    }
  }

  const maxPage = Math.max(
    1,
    Math.ceil((data?.history.total ?? 0) / 20),
  )
  if (localHistory && data && page > maxPage) setPage(maxPage)
  const historyItems = data?.history.items ?? []
  const visibleHistory = localHistory
    ? historyItems.slice((page - 1) * 20, page * 20)
    : historyItems

  return {
    page, setPage, maxPage,
    setSelectedId, selectedId,
    busy, loading, error, actionError, success,
    data, active, revision, visibleHistory,
    staff, canCreate, canEdit, canWithdraw,
    changeRevision, saved, refresh,
  }
}
