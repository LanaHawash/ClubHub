import type { ReactNode } from 'react'

import { cx } from '../utils/uiStyles'
import Album from './regulars/Album'
import Asleep from './regulars/Asleep'
import Cans from './regulars/Cans'
import Door from './regulars/Door'
import Easel from './regulars/Easel'
import Excited from './regulars/Excited'
import Ladder from './regulars/Ladder'
import Megaphone from './regulars/Megaphone'
import Search from './regulars/Search'
import Tea from './regulars/Tea'
import Waiting from './regulars/Waiting'

/** The ClubHub characters, "the Regulars". Each one keeps an empty place company. */
const scenes = {
  album: Album,
  asleep: Asleep,
  cans: Cans,
  door: Door,
  easel: Easel,
  excited: Excited,
  ladder: Ladder,
  megaphone: Megaphone,
  search: Search,
  tea: Tea,
  waiting: Waiting,
}

const widths = {
  sm: 'max-w-[190px]',
  md: 'max-w-[300px]',
  lg: 'max-w-[400px]',
}

type Props = {
  scene: keyof typeof scenes
  title: string
  text?: ReactNode
  size?: keyof typeof widths
  /** Puts the words beside the drawing where there is room. */
  beside?: boolean
  /** Leaves out the card, for places that already have one. */
  bare?: boolean
  className?: string
  /** Buttons. */
  children?: ReactNode
}

export default function EmptyScene({
  scene, title, text, size = 'md', beside = false, bare = false, className, children,
}: Props) {
  const Drawing = scenes[scene]
  const small = size === 'sm'

  return (
    <div
      className={cx(
        'flex flex-col items-center text-center text-ink',
        beside && 'sm:flex-row sm:text-left',
        beside && (small ? 'sm:gap-7' : 'sm:gap-12'),
        !bare && 'rounded-[28px] border border-ink/10 bg-card',
        !bare && (small ? 'px-5 pb-6 pt-3' : 'px-6 pb-10 pt-6'),
        className,
      )}
    >
      <div className={cx('w-full shrink-0', widths[size])}>
        <Drawing />
      </div>
      <div className={cx('min-w-0 max-w-md', beside ? 'mt-4 sm:mt-0' : small ? 'mt-3' : 'mt-5')}>
        <p className={cx('font-display leading-none', small ? 'text-[28px]' : 'text-4xl')}>{title}</p>
        {text && <p className={cx('mt-2.5 text-balance text-ink-2', small && 'text-sm')}>{text}</p>}
        {children && (
          <div className={cx('mt-5 flex flex-wrap gap-2.5', beside ? 'justify-center sm:justify-start' : 'justify-center')}>
            {children}
          </div>
        )}
      </div>
    </div>
  )
}
