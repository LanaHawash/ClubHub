import {
  Award, Check, Clock, LogOut, Minus, PenLine, RefreshCw, Star, Ticket, Wallet, X, type LucideIcon,
} from 'lucide-react'

import { formatStoryTime, type StoryIcon, type StoryStep, type StoryTone } from '../../utils/activityStory.ts'
import { cx } from '../../utils/uiStyles'

const icons: Record<StoryIcon, LucideIcon> = {
  sign: PenLine,
  ticket: Ticket,
  star: Star,
  check: Check,
  award: Award,
  clock: Clock,
  leave: LogOut,
  refused: X,
  swap: RefreshCw,
  absent: Minus,
  wallet: Wallet,
}

const tones: Record<StoryTone, string> = {
  sign: 'bg-card text-plum ring-2 ring-inset ring-plum',
  good: 'bg-mint text-[#16342a]',
  done: 'bg-plum text-white',
  gold: 'bg-butter text-ink ring-2 ring-inset ring-ink',
  next: 'text-ink-2 outline-2 -outline-offset-2 outline-dashed outline-ink-2/60',
  bad: 'bg-rose-soft text-[#6e1630]',
  waiting: 'bg-[#fdf3cd] text-ink ring-2 ring-inset ring-[#e3b42f]',
}

export default function ActivityStory({ steps }: { steps: StoryStep[] }) {
  return (
    <ol>
      {steps.map((step, i) => {
        const Icon = icons[step.icon]
        return (
          <li key={step.id} className="grid grid-cols-[40px_1fr] gap-x-3.5">
            <span className="flex flex-col items-center" aria-hidden="true">
              <span className={cx('grid size-10 shrink-0 place-items-center rounded-full', tones[step.tone])}>
                <Icon size={18} />
              </span>
              {i < steps.length - 1 && <span className="min-h-4 w-0.5 flex-1 bg-ink/15" />}
            </span>
            <div className="pb-3.5 pt-2">
              <p className={cx(
                'flex flex-wrap justify-between gap-x-3 leading-snug',
                step.tone === 'next' ? 'font-medium text-ink-2' : 'font-bold',
              )}>
                <span>{step.title}</span>
                {step.at && (
                  <time dateTime={step.at} className="text-sm font-medium text-ink-2">{formatStoryTime(step.at)}</time>
                )}
              </p>
              {step.note && <p className="text-sm text-ink-2">{step.note}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
