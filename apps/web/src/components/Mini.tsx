import BellRinger from './regulars/BellRinger'
import CalendarDone from './regulars/CalendarDone'
import CardHolder from './regulars/CardHolder'
import CoinHug from './regulars/CoinHug'
import CoinRoll from './regulars/CoinRoll'
import Dust from './regulars/Dust'
import Finished from './regulars/Finished'
import Hourglass from './regulars/Hourglass'
import HourglassDone from './regulars/HourglassDone'
import Lanyard from './regulars/Lanyard'
import Mailbox from './regulars/Mailbox'
import Nominee from './regulars/Nominee'
import PaperPlane from './regulars/PaperPlane'
import Party from './regulars/Party'
import Purse from './regulars/Purse'
import Scan from './regulars/Scan'
import Sitting from './regulars/Sitting'
import Stroll from './regulars/Stroll'
import Telescope from './regulars/Telescope'
import Writer from './regulars/Writer'
import { cx } from '../utils/uiStyles'

/** The small ClubHub characters that stand on headings, cards and panels. */
const minis = {
  card: CardHolder,
  party: Party,
  money: CoinHug,
  bell: BellRinger,
  nominee: Nominee,
  lanyard: Lanyard,
  scan: Scan,
  roll: CoinRoll,
  stroll: Stroll,
  hourglass: Hourglass,
  hourglassDone: HourglassDone,
  purse: Purse,
  mailbox: Mailbox,
  dust: Dust,
  telescope: Telescope,
  calendar: CalendarDone,
  post: PaperPlane,
  sitting: Sitting,
  writer: Writer,
  finished: Finished,
}

export type MiniName = keyof typeof minis

export default function Mini({ name, className }: { name: MiniName; className?: string }) {
  const Drawing = minis[name]
  return <div aria-hidden="true" className={cx('shrink-0', className)}><Drawing /></div>
}
