import type { EventStatus } from '../api/events.types'

export const EVENT_STATUS: Record<
  EventStatus,
  {
    label: string
    cls: string
  }
> = {
  DRAFT: {
    label: 'Draft',
    cls: 'bg-ink/10 text-ink-2',
  },

  AWAITING_COLLABORATORS: {
    label: 'Awaiting collaborators',
    cls: 'bg-butter text-ink',
  },

  PENDING_APPROVAL: {
    label: 'Awaiting approval',
    cls: 'bg-butter text-ink',
  },

  REJECTED: {
    label: 'Needs changes',
    cls: 'bg-rose-soft text-[#6e1630]',
  },

  PUBLISHED: {
    label: 'Published',
    cls: 'bg-mint text-[#16342a]',
  },

  CANCELLED: {
    label: 'Cancelled',
    cls: 'bg-ink/10 text-ink-2',
  },
}
