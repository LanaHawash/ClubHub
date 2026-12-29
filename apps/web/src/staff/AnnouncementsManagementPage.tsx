import EmptyScene from '../components/EmptyScene'
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  createAnnouncementDraft,
  updateAnnouncementDraft,
  deleteAnnouncementDraft,
  publishAnnouncement,
  withdrawAnnouncement,
  createAnnouncementRepublication,
  safeAnnouncementLink,
} from '../api/announcements'

import { EventApiError } from '../api/events'

import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_CATEGORY_LABELS,
} from '../api/announcements.types'

import type {
  AnnouncementCategory,
  AnnouncementDraftInput,
  AnnouncementDraftUpdate,
  AnnouncementStatusFilter,
  ManagedAnnouncement,
} from '../api/announcements.types'

import {
  useManagedAnnouncements,
} from '../hooks/useAnnouncements'

import {
  Btn,
  Chip,
  PageHead,
  Panel,
} from './EventAdminUI'

import { inputCls } from '../utils/uiStyles'

import AnnouncementEditor from './AnnouncementEditor'

import AnnouncementActionDialog from './AnnouncementActionDialog'

import type {
  AnnouncementAction,
} from './AnnouncementActionDialog'

type Props = {
  accessToken: string
}

type EditorState = {
  announcement: ManagedAnnouncement | null
}

type ActionState = {
  action: AnnouncementAction
  announcement: ManagedAnnouncement
}

const STATUS_OPTIONS: {
  value: AnnouncementStatusFilter
  label: string
}[] = [
  { value: 'ALL', label: 'All announcements' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
]

const STATUS_STYLES = {
  DRAFT: 'bg-butter text-ink',
  PUBLISHED: 'bg-mint text-ink',
  EXPIRED: 'bg-ink/10 text-ink-2',
  WITHDRAWN: 'bg-rose-soft text-ink',
}

const STATUS_LABELS = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  EXPIRED: 'Expired',
  WITHDRAWN: 'Withdrawn',
}

function isAuthorizationError(
  cause: unknown,
): boolean {
  return (
    cause instanceof EventApiError &&
    (
      cause.status === 401 ||
      cause.status === 403
    )
  )
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : 'Unable to complete the announcement request.'
}

function formatDate(value: string | null): string {
  if (!value) return 'Not set'

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return 'Unavailable'
  }

  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function audienceLabel(
  announcement: ManagedAnnouncement,
): string {
  if (announcement.targetAll) {
    return 'All students'
  }

  return [
    ...announcement.faculties.map(
      faculty => faculty.name,
    ),
    ...announcement.majors.map(
      major => major.name,
    ),
  ].join(' · ')
}

function AnnouncementHistoryCard({
  announcement,
  busy,
  onEdit,
  onAction,
}: {
  announcement: ManagedAnnouncement
  busy: boolean
  onEdit: () => void
  onAction: (action: AnnouncementAction) => void
}) {
  const effectiveStatus =
    announcement.effectiveStatus

  const isDraft =
    announcement.status === 'DRAFT'

  const isPublished =
    announcement.status === 'PUBLISHED'

  const canReplace =
    announcement.status === 'WITHDRAWN' &&
    !announcement.nextAnnouncement

  const link =
    safeAnnouncementLink(announcement.linkUrl)

  return (
    <article className="min-w-0 rounded-2xl border border-ink/10 bg-card p-5">

      <div className="flex flex-wrap items-center gap-2">
        <Chip className={STATUS_STYLES[effectiveStatus]}>
          {STATUS_LABELS[effectiveStatus]}
        </Chip>

        <Chip className="bg-lilac/40 text-ink">
          {ANNOUNCEMENT_CATEGORY_LABELS[
            announcement.category
          ]}
        </Chip>

        {announcement.priority === 'IMPORTANT' && (
          <Chip className="bg-butter text-ink">
            Important
          </Chip>
        )}
      </div>

      <h3 className="mt-4 break-words font-display text-3xl leading-tight [overflow-wrap:anywhere]">
        {announcement.title}
      </h3>

      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">
        {announcement.content}
      </p>

      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-sm font-semibold text-plum underline [overflow-wrap:anywhere]"
        >
          {link}
        </a>
      )}

      <dl className="mt-5 grid gap-4 rounded-xl bg-paper p-4 text-sm sm:grid-cols-2">

        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs font-semibold text-ink-2">
             Student audience
          </dt>

          <dd className="mt-1 [overflow-wrap:anywhere]">
            {audienceLabel(announcement)}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-semibold text-ink-2">
            Created
          </dt>

          <dd className="mt-1">
            {formatDate(announcement.createdAt)}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-semibold text-ink-2">
            Published
          </dt>

          <dd className="mt-1">
            {formatDate(announcement.publishedAt)}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-semibold text-ink-2">
            Display until
          </dt>

          <dd className="mt-1">
            {announcement.displayUntil
              ? formatDate(announcement.displayUntil)
              : 'Until withdrawn'}
          </dd>
        </div>

        {announcement.withdrawnAt && (
          <div>
            <dt className="text-xs font-semibold text-ink-2">
              Withdrawn
            </dt>

            <dd className="mt-1">
              {formatDate(announcement.withdrawnAt)}
            </dd>
          </div>
        )}
      </dl>

      {announcement.nextAnnouncement && (
        <p className="mt-3 text-sm text-ink-2">
          A replacement exists. Its status is{' '}
          {STATUS_LABELS[
            announcement.nextAnnouncement.status
          ]}.
        </p>
      )}

      <details className="mt-3 text-xs">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-ink-2">
          Record details
        </summary>

        <dl className="grid gap-3">
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-ink-2">
              Created by account
            </dt>

            <dd className="mt-1 text-xs [overflow-wrap:anywhere]">
              {announcement.createdByAccountId}
            </dd>
          </div>

          {announcement.publishedByAccountId && (
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-ink-2">
                Published by account
              </dt>

              <dd className="mt-1 text-xs [overflow-wrap:anywhere]">
                {announcement.publishedByAccountId}
              </dd>
            </div>
          )}

          {announcement.withdrawnByAccountId && (
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-ink-2">
                Withdrawn by account
              </dt>

              <dd className="mt-1 text-xs [overflow-wrap:anywhere]">
                {announcement.withdrawnByAccountId}
              </dd>
            </div>
          )}
        </dl>

        {announcement.previousAnnouncementId && (
          <p className="mt-3 rounded-xl bg-lilac/30 p-3 text-xs [overflow-wrap:anywhere]">
            Replacement of announcement:{' '}
            {announcement.previousAnnouncementId}
          </p>
        )}

        {announcement.nextAnnouncement && (
          <div className="mt-3 rounded-xl bg-lilac/30 p-3 text-xs [overflow-wrap:anywhere]">
            <p>
              Replacement created:{' '}
              {announcement.nextAnnouncement.id}
            </p>

            <p className="mt-1">
              Replacement status:{' '}
              {STATUS_LABELS[
                announcement.nextAnnouncement.status
              ]}
            </p>
          </div>
        )}
      </details>

      {(isDraft || isPublished || canReplace) && (
        <div className="mt-5 flex flex-wrap gap-2">

          {isDraft && (
            <>
              <Btn
                size="sm"
                v="ghost"
                disabled={busy}
                onClick={onEdit}
              >
                Edit draft
              </Btn>

              <Btn
                size="sm"
                disabled={busy}
                onClick={() => onAction('publish')}
              >
                Publish
              </Btn>

              <Btn
                size="sm"
                v="ghost"
                disabled={busy}
                onClick={() => onAction('delete')}
              >
                Delete draft
              </Btn>
            </>
          )}

          {isPublished && (
            <Btn
              size="sm"
              v="rose"
              disabled={busy}
              onClick={() => onAction('withdraw')}
            >
              Withdraw
            </Btn>
          )}

          {canReplace && (
            <Btn
              size="sm"
              disabled={busy}
              onClick={() => onAction('republication')}
            >
              Create replacement draft
            </Btn>
          )}
        </div>
      )}
    </article>
  )
}

export default function AnnouncementsManagementPage({
  accessToken,
}: Props) {
  const [page, setPage] = useState(1)

  const [status, setStatus] =
    useState<AnnouncementStatusFilter>('ALL')

  const [category, setCategory] =
    useState<AnnouncementCategory | undefined>(
      undefined,
    )

  const [editor, setEditor] =
    useState<EditorState | null>(null)

  const [action, setAction] =
    useState<ActionState | null>(null)

  const [busy, setBusy] = useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  const [accessDenied, setAccessDenied] =
    useState(false)

  const focusRef = useRef<HTMLDivElement>(null)
  const restoreHistoryFocus = useRef(false)

  useEffect(() => {
    if (!action && !busy && restoreHistoryFocus.current) {
      restoreHistoryFocus.current = false
      focusRef.current?.focus()
    }
  }, [action, busy])

  const mutationRef =
    useRef<AbortController | null>(null)

  const resource = useManagedAnnouncements(
    accessToken,
    page,
    status,
    category,
    !accessDenied,
  )

  const authorizationFailed =
    accessDenied ||
    isAuthorizationError(resource.cause)

  useEffect(() => {
    return () => {
      mutationRef.current?.abort()
      mutationRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!isAuthorizationError(resource.cause)) {
      return
    }

    mutationRef.current?.abort()
    mutationRef.current = null

    setAccessDenied(true)
    setEditor(null)
    setAction(null)
    setError(null)
    setSuccess(null)
    setBusy(false)
  }, [resource.cause])

  useEffect(() => {
    if (
      resource.data &&
      page > 1 &&
      resource.data.items.length === 0
    ) {
      const lastPage = Math.max(
        1,
        Math.ceil(
          resource.data.total /
          resource.data.limit,
        ),
      )

      setPage(Math.min(page - 1, lastPage))
    }
  }, [resource.data, page])

  function denyAccess() {
    setAccessDenied(true)
    setEditor(null)
    setAction(null)
    setError(null)
    setSuccess(null)
  }

  function resetFeedback() {
    setError(null)
    setSuccess(null)
  }

  function refreshHistory() {
    setPage(1)
    resource.refresh()
  }

  function openEditor(
    announcement: ManagedAnnouncement | null,
  ) {
    if (mutationRef.current || authorizationFailed) {
      return
    }

    resetFeedback()
    setAction(null)
    setEditor({ announcement })
  }

  function openAction(
    announcement: ManagedAnnouncement,
    selectedAction: AnnouncementAction,
  ) {
    if (mutationRef.current || authorizationFailed) {
      return
    }

    resetFeedback()
    setEditor(null)

    setAction({
      action: selectedAction,
      announcement,
    })
  }

  async function runMutation(
    operation: (signal: AbortSignal) => Promise<void>,
  ) {
    if (
      mutationRef.current ||
      authorizationFailed
    ) {
      return
    }

    const controller = new AbortController()

    mutationRef.current = controller

    setBusy(true)
    resetFeedback()

    try {
      await operation(controller.signal)
    } catch (cause) {
      if (controller.signal.aborted) return

      if (isAuthorizationError(cause)) {
        denyAccess()
      } else {
        setError(errorMessage(cause))

        if (
          cause instanceof EventApiError &&
          (
            cause.status === 404 ||
            cause.status === 409
          )
        ) {
          resource.refresh()
        }
      }
    } finally {
      if (mutationRef.current === controller) {
        mutationRef.current = null

        if (!controller.signal.aborted) {
          setBusy(false)
        }
      }
    }
  }

  async function saveDraft(
    input: AnnouncementDraftInput |
      AnnouncementDraftUpdate,
  ) {
    if (!editor) return

    const existing = editor.announcement

    await runMutation(async signal => {
      if (existing) {
        await updateAnnouncementDraft(
          accessToken,
          existing.id,
          input,
          signal,
        )
      } else {
        await createAnnouncementDraft(
          accessToken,
          input as AnnouncementDraftInput,
          signal,
        )
      }

      if (signal.aborted) return

      setEditor(null)

      setSuccess(
        existing
          ? 'Announcement draft updated.'
          : 'Announcement draft created.',
      )

      setStatus('DRAFT')
      setCategory(undefined)

      refreshHistory()
    })
  }

  async function confirmAction() {
    if (!action) return

    const selected = action

    const id = selected.announcement.id

    await runMutation(async signal => {
      let message = ''

      let replacement: ManagedAnnouncement | null =
        null

      switch (selected.action) {
        case 'publish':
          await publishAnnouncement(
            accessToken,
            id,
            signal,
          )

          message = 'Announcement published.'
          break

        case 'withdraw':
          await withdrawAnnouncement(
            accessToken,
            id,
            signal,
          )

          message = 'Announcement withdrawn.'
          break

        case 'delete':
          await deleteAnnouncementDraft(
            accessToken,
            id,
            signal,
          )

          message = 'Announcement draft deleted.'
          break

        case 'republication':
          replacement =
            await createAnnouncementRepublication(
              accessToken,
              id,
              signal,
            )

          message = 'Replacement draft created.'
          break
      }

      if (signal.aborted) return

      restoreHistoryFocus.current = true
      setAction(null)
      setSuccess(message)

      if (replacement) {
        setStatus('DRAFT')
        setCategory(undefined)

        setEditor({
          announcement: replacement,
        })
      }

      refreshHistory()
    })
  }

  if (authorizationFailed) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHead
          eyebrow="Deanship"
          title="Announcements"
        />

        <p
          role="alert"
          className="rounded-2xl border border-rose/30 bg-rose/10 p-5 text-sm"
        >
          Your session has expired or you no longer
          have permission to manage announcements.
          Sign in again to continue.
        </p>
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-5xl space-y-6 anim-rise">

      <div ref={focusRef} tabIndex={-1} aria-label="Announcements management">
      <PageHead
        eyebrow="Deanship"
        title="Announcements"
        sub="Publish university announcements and manage their history."
        action={
          !editor && (
            <Btn
              disabled={
                busy ||
                resource.loading ||
                Boolean(resource.error) ||
                !resource.data
              }
              onClick={() => openEditor(null)}
            >
              New announcement
            </Btn>
          )
        }
      />

      </div>

      {success && (
        <p
          role="status"
          className="rounded-xl bg-mint/40 p-4 text-sm"
        >
          {success}
        </p>
      )}

      {editor && (
        <AnnouncementEditor
          key={
            editor.announcement?.id ??
            'new-announcement'
          }
          announcement={editor.announcement}
          busy={busy}
          error={error}
          onSave={saveDraft}
          onCancel={() => {
            if (mutationRef.current) return

            setEditor(null)
            resetFeedback()
          }}
        />
      )}

      {!editor && (
        <>
          <Panel title="Announcement history">

            <div className="grid gap-4 sm:grid-cols-2">

              <label className="block">
                <span className="mb-2 block text-sm font-semibold">
                  Status
                </span>

                <select
                  value={status}
                  disabled={busy || Boolean(action)}
                  className={inputCls}
                  onChange={event => {
                    setStatus(
                      event.target.value as AnnouncementStatusFilter,
                    )

                    setPage(1)
                    resetFeedback()
                  }}
                >
                  {STATUS_OPTIONS.map(option => (
                    <option
                      key={option.value}
                      value={option.value}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold">
                  Category
                </span>

                <select
                  value={category ?? ''}
                  disabled={busy || Boolean(action)}
                  className={inputCls}
                  onChange={event => {
                    setCategory(
                      event.target.value
                        ? event.target.value as AnnouncementCategory
                        : undefined,
                    )

                    setPage(1)
                    resetFeedback()
                  }}
                >
                  <option value="">
                    All categories
                  </option>

                  {ANNOUNCEMENT_CATEGORIES.map(item => (
                    <option key={item} value={item}>
                      {ANNOUNCEMENT_CATEGORY_LABELS[item]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {resource.data && (
              <p className="mt-4 text-sm text-ink-2">
                {resource.data.total}{' '}
                {resource.data.total === 1
                  ? 'announcement'
                  : 'announcements'}
              </p>
            )}
          </Panel>

          {resource.loading && (
            <p
              role="status"
              className="rounded-xl bg-card p-5 text-sm text-ink-2"
            >
              Loading announcements…
            </p>
          )}

          {resource.error && (
            <div className="rounded-xl bg-rose/10 p-4">
              <p role="alert" className="text-sm">
                {resource.error}
              </p>

              <Btn
                v="ghost"
                size="sm"
                className="mt-3"
                disabled={busy}
                onClick={resource.refresh}
              >
                Retry
              </Btn>
            </div>
          )}

          {!resource.loading &&
            !resource.error &&
            resource.data?.items.length === 0 && (
              <EmptyScene
                scene="megaphone"
                title="No announcements"
                text="No announcements match the selected filters."
              />
            )}

          {!resource.error &&
            resource.data?.items.map(announcement => (
              <AnnouncementHistoryCard
                key={announcement.id}
                announcement={announcement}
                busy={busy || Boolean(action)}
                onEdit={() =>
                  openEditor(announcement)
                }
                onAction={selectedAction =>
                  openAction(
                    announcement,
                    selectedAction,
                  )
                }
              />
            ))}

          {resource.data &&
            !resource.error &&
            (
              page > 1 ||
              resource.data.hasMore
            ) && (
              <div className="flex flex-wrap items-center justify-between gap-3">

                <Btn
                  v="ghost"
                  disabled={
                    page <= 1 ||
                    busy ||
                    Boolean(action)
                  }
                  onClick={() =>
                    setPage(previous =>
                      Math.max(1, previous - 1),
                    )
                  }
                >
                  Previous
                </Btn>

                <p className="text-sm text-ink-2">
                  Page {page} of{' '}
                  {Math.max(
                    1,
                    Math.ceil(
                      resource.data.total /
                      resource.data.limit,
                    ),
                  )}
                </p>

                <Btn
                  v="ghost"
                  disabled={
                    !resource.data.hasMore ||
                    busy ||
                    Boolean(action)
                  }
                  onClick={() =>
                    setPage(previous => previous + 1)
                  }
                >
                  Next
                </Btn>
              </div>
            )}
        </>
      )}

      {action && (
        <AnnouncementActionDialog
          key={`${action.announcement.id}:${action.action}`}
          action={action.action}
          announcement={action.announcement}
          busy={busy}
          error={error}
          onClose={() => {
            if (mutationRef.current) return

            setAction(null)
            resetFeedback()
          }}
          fallbackFocus={() => focusRef.current}
          onConfirm={() => {
            void confirmAction()
          }}
        />
      )}
    </section>
  )
}