import { Award, Check, Clock, Minus, Ticket, Wallet, type LucideIcon } from 'lucide-react'

import type { ActivityDayKind } from '../../utils/studentActivityCalendar.ts'

type DayKind = { label: string; Icon: LucideIcon; day: string; event: string; struck?: boolean }

/** How each kind of day looks. The first kinds win when a day has several. */
export const dayKinds: Record<ActivityDayKind, DayKind> = {
  earned: {
    label: 'Certificate earned', Icon: Award, day: 'bg-[#fbefc2]',
    event: 'bg-butter text-ink ring-[1.5px] ring-inset ring-ink',
  },
  upcoming: {
    label: 'Coming up, you have a place', Icon: Ticket, day: 'bg-[#f7e3e7]',
    event: 'bg-rose text-white',
  },
  payment: {
    label: 'Waiting for payment', Icon: Wallet, day: 'bg-card ring-2 ring-inset ring-[#e3b42f]',
    event: 'bg-[#fdf3cd] text-ink outline-2 -outline-offset-2 outline-dashed outline-[#a87c0a]',
  },
  expected: {
    label: 'Certificate on its way', Icon: Award, day: 'bg-[#dcf3e8]',
    event: 'bg-mint text-[#16342a]',
  },
  checking: {
    label: 'Attendance being checked', Icon: Clock, day: 'day-wait',
    event: 'bg-card text-plum ring-2 ring-inset ring-plum',
  },
  past: {
    label: 'Past event', Icon: Check, day: 'bg-[#dfe6f3]',
    event: 'bg-plum text-white',
  },
  missed: {
    label: 'Missed', Icon: Minus, day: 'bg-paper-2',
    event: 'bg-paper text-ink-2 ring-[1.5px] ring-inset ring-ink-2/40', struck: true,
  },
}

export const dayKindOrder = Object.keys(dayKinds) as ActivityDayKind[]

export const categoryDots: Record<string, string> = {
  WORKSHOP: '#f5d968',
  SEMINAR: '#c9d4ea',
  CAMPAIGN: '#a8e6cf',
  CONFERENCE: '#1b2a4a',
  SOCIAL: '#eeb3c2',
  VOLUNTEERING: '#5fbf9b',
  COMPETITION: '#8a1c3b',
  TALK: '#7f97bf',
  PERFORMANCE: '#c9683c',
  OTHER: '#b9ae9b',
}
