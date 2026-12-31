import type { StudentCvDraft } from '../../api/studentCv.types.ts'
import { formatEventDate } from '../../utils/eventDates'
import { Btn } from '../FigmaUI'
import Mini from '../Mini'

const sketch = [
  { heading: 62, lines: [100, 82] },
  { heading: 84, lines: [94, 100, 60] },
  { heading: 48, lines: [88, 70] },
]

/** The way in to the CV from the profile page. */
export default function CvCard({ name, major, draft, loading, error, onRetry, onOpen }: {
  name: string
  major: string
  draft: StudentCvDraft | null
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpen: (step: 1 | 3) => void
}) {
  const failed = !draft && Boolean(error)
  const [title, text] = failed
    ? ['Your CV did not load', 'What you typed before is still saved.']
    : draft?.exists
      ? ['Your CV details are saved', draft.updatedAt && `Last updated ${formatEventDate({ startsAt: draft.updatedAt, startDate: null })}.`]
      : ['Your club life, on one page', 'ClubHub adds what you led, organized, attended and earned. You add the rest.']

  return (
    <div className="flex flex-wrap items-end gap-x-7 overflow-hidden rounded-[32px] bg-plum px-[clamp(20px,4vw,48px)] text-paper">
      <Mini name="writer" className="w-[170px] bg-[radial-gradient(closest-side,#ffffff1f,#ffffff00)] max-sm:mt-6" />
      <div className="min-w-0 flex-[1_1_300px] pb-[38px] pt-[34px]">
        {loading && !draft ? (
          <p role="status">Loading your CV…</p>
        ) : (
          <>
            <p role={failed ? 'alert' : undefined} className="font-display text-[40px] leading-none">{title}</p>
            {text && <p className="mt-2.5 max-w-[460px] text-white/80">{text}</p>}
            <div className="mt-5 flex flex-wrap gap-2.5">
              {failed ? (
                <Btn v="butter" className="min-h-11" onClick={onRetry}>Try again</Btn>
              ) : draft?.exists ? (
                <>
                  <Btn v="butter" className="min-h-11" onClick={() => onOpen(3)}>Preview and download</Btn>
                  <Btn v="light" className="min-h-11" onClick={() => onOpen(1)}>Edit my details</Btn>
                </>
              ) : (
                <Btn v="butter" className="min-h-11" onClick={() => onOpen(1)}>Make my CV</Btn>
              )}
            </div>
          </>
        )}
      </div>
      <div aria-hidden="true" className="mx-auto -mb-3.5 mt-[26px] h-[236px] w-[210px] shrink-0 rotate-3 overflow-hidden rounded-t-lg bg-white text-ink shadow-[0_18px_40px_-18px_#000000a6]">
        <div className="bg-plum px-[18px] py-4 text-white">
          <p className="truncate font-display text-2xl leading-none">{name}</p>
          <p className="mt-1 truncate text-[9px]">{major}</p>
        </div>
        <div className="px-[18px] py-3.5">
          {sketch.map(({ heading, lines }) => (
            <div key={heading} className="mb-3.5">
              <div className="h-[7px] rounded bg-rose" style={{ width: heading }} />
              {lines.map(width => <div key={width} className="mt-[7px] h-[5px] rounded bg-ink/15" style={{ width: `${width}%` }} />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
