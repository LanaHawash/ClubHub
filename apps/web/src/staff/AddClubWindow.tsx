import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Banknote, Plus, Trash2, UserCheck } from 'lucide-react'
import Mini from '../components/Mini'
import { Modal } from '../components/PaymentUI'
import { WindowBody, WindowButton, WindowError, WindowFoot } from '../components/WindowParts'
import { adminInput } from '../utils/clubAdminFormat'
import { eventLocalDate } from '../utils/eventDates'
import { membershipClosingDateToUtc, membershipDateToUtc } from '../utils/membershipDates'
import { cx } from '../utils/uiStyles'
import { AdminField, Pill } from './ClubAdminUI'
import ClubImageUpload from './ClubImageUpload'
import ClubLabelsPicker, { type ClubLabelsSelection } from './ClubLabelsPicker'
import StudentBoardPicker from './StudentBoardPicker'

type Classification = 'GENERAL' | 'FACULTY_BASED' | 'MAJOR_BASED'
type BoardMember = {
  key: number
  studentId: string
  name: string
  universityId: string
  role: string
  startDate: string
  endDate: string
}

type Props = {
  accessToken: string
  faculties: { id: string; name: string }[]
  majors: { id: string; name: string; facultyId: string }[]
  universityDataLoading: boolean
  universityDataError: string
  supervisors: { id: string; fullName: string }[]
  supervisorsLoading: boolean
  supervisorsError: string
  onClose: () => void
  /** Runs after the club is saved and before the window closes. */
  onCreated: () => Promise<void>
}

const STEPS = ['Club details', 'Who can join', 'Joining and fees', 'Board', 'Labels']

const KINDS = [
  ['MAJOR_BASED', 'Major club', 'Only chosen majors'],
  ['FACULTY_BASED', 'Faculty club', 'One whole faculty'],
  ['GENERAL', 'University-wide club', 'Every student'],
] as const

const input = cx(adminInput, 'block w-full min-w-0')
// The university's day, which starts before the UTC one.
const today = () => eventLocalDate(new Date())
const emptyMember = (key: number, role = ''): BoardMember =>
  ({ key, studentId: '', name: '', universityId: '', role, startDate: today(), endDate: '' })

const validFee = (value: string) =>
  /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value) && Number(value) > 0

const readableDay = (day: string) => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Hebron', day: 'numeric', month: 'short', year: 'numeric',
    }).format(membershipDateToUtc(day))
  } catch {
    return day
  }
}

function StepTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div className="mb-4">
      <h3 tabIndex={-1} className="font-display text-[30px] leading-tight outline-none">{children}</h3>
      {sub && <p className="mt-1 text-[15px] text-ink-2">{sub}</p>}
    </div>
  )
}

/** Creates a club in five short steps. Nothing is saved before the last one. */
export default function AddClubWindow({
  accessToken, faculties, majors, universityDataLoading, universityDataError,
  supervisors, supervisorsLoading, supervisorsError, onClose, onCreated,
}: Props) {
  const [step, setStep] = useState(1)
  const [reached, setReached] = useState(1)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [name, setName] = useState('')
  const [supervisorId, setSupervisorId] = useState('')
  const [description, setDescription] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [foundedYear, setFoundedYear] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [classification, setClassification] = useState<Classification>('GENERAL')
  const [facultyId, setFacultyId] = useState('')
  const [majorIds, setMajorIds] = useState<string[]>([])
  const [windowEnabled, setWindowEnabled] = useState(false)
  const [windowStart, setWindowStart] = useState('')
  const [windowEnd, setWindowEnd] = useState('')
  const [firstFee, setFirstFee] = useState('')
  const [renewalFee, setRenewalFee] = useState('')
  const [board, setBoard] = useState<BoardMember[]>(() => [
    emptyMember(1, 'President'),
    emptyMember(2, 'Vice President'),
  ])
  const [labels, setLabels] = useState<ClubLabelsSelection>({ labelIds: [], newLabels: [] })

  const form = useRef<HTMLFormElement>(null)
  const nextKey = useRef(3)
  const movedAt = useRef(0)
  const shownStep = useRef(1)

  // A new step starts at its top, and screen readers hear its title.
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    form.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 })
    form.current
      ?.querySelector<HTMLElement>(`[data-step="${step}"] h3`)
      ?.focus({ preventScroll: true })
  }, [step])

  // A message below a long step would otherwise stay out of sight.
  useEffect(() => {
    if (error) form.current?.querySelector('[data-problem]')?.scrollIntoView({ block: 'center' })
  }, [error])

  const selectedBoard = board.filter(member => member.studentId)

  function problemIn(number: number): string {
    if (number === 1) {
      if (name.trim().length < 2 || !description.trim() || !contactEmail.trim()) {
        return 'Write the club name, description and contact email.'
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) return 'Write a full email address.'
      const year = foundedYear.trim() ? Number(foundedYear) : undefined
      if (year !== undefined && (!Number.isInteger(year) || year < 1800 || year > 2100)) {
        return 'The founded year must be between 1800 and 2100.'
      }
      if (uploading) return 'Wait until the photo has finished uploading.'
    }
    if (number === 2 && classification !== 'GENERAL') {
      if (universityDataLoading || universityDataError) {
        return 'The faculties and majors are not available. Try again after they load.'
      }
      if (classification === 'FACULTY_BASED' && !facultyId) return 'Choose a faculty.'
      if (classification === 'MAJOR_BASED' && !majorIds.length) return 'Choose at least one major.'
    }
    if (number === 3) {
      if (windowEnabled) {
        if (!windowStart || !windowEnd) return 'Choose both dates.'
        if (windowEnd < windowStart) return 'The closing date must come after the opening date.'
        try {
          const opening = membershipDateToUtc(windowStart)
          const closing = membershipClosingDateToUtc(windowEnd)
          if (opening <= new Date()) return 'The opening date must be in the future.'
          if (closing <= opening) return 'The closing date must come after the opening date.'
        } catch {
          return 'Choose real dates.'
        }
      }
      if (!validFee(firstFee) || !validFee(renewalFee)) {
        return 'Both fees must be more than 0, with at most two decimals.'
      }
    }
    if (number === 4) {
      if (!selectedBoard.length || selectedBoard.some(member => !member.role.trim())) {
        return 'Choose at least one board member and write each role.'
      }
      if (new Set(selectedBoard.map(member => member.studentId)).size !== selectedBoard.length) {
        return 'The same student is on the board twice.'
      }
      if (selectedBoard.some(member =>
        !member.startDate || !member.endDate || member.endDate < member.startDate)) {
        return 'Every board member needs a start date and an end date after it.'
      }
      if (selectedBoard.some(member => member.startDate < today())) {
        return 'A board role cannot start before today.'
      }
    }
    return ''
  }

  function goTo(target: number) {
    if (saving) return
    // Moving forward checks every step on the way; going back is always possible.
    for (let number = step; number < target; number++) {
      const problem = problemIn(number)
      if (problem) {
        movedAt.current = Date.now()
        setStep(number)
        setError(problem)
        return
      }
    }
    movedAt.current = Date.now()
    setError('')
    setStep(target)
    setReached(current => Math.max(current, target))
  }

  function change<T>(set: (value: T) => void) {
    return (value: T) => {
      setError('')
      set(value)
    }
  }

  function changeMember(key: number, next: Partial<BoardMember>) {
    setError('')
    setBoard(items => items.map(item => item.key === key ? { ...item, ...next } : item))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    if (step < STEPS.length) {
      goTo(step + 1)
      return
    }
    // A double click on Next must not create the club.
    if (Date.now() - movedAt.current < 500) return
    for (let number = 1; number < STEPS.length; number++) {
      const problem = problemIn(number)
      if (problem) {
        setStep(number)
        setError(problem)
        return
      }
    }

    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/clubs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          contactEmail: contactEmail.trim().toLowerCase(),
          classification,
          labelIds: labels.labelIds,
          newLabels: labels.newLabels,
          facultyId: classification === 'FACULTY_BASED' ? facultyId : null,
          eligibleMajorIds: classification === 'MAJOR_BASED' ? majorIds : [],
          supervisorId: supervisorId || null,
          membership: {
            firstTimeFee: firstFee,
            renewalFee,
            currency: 'ILS',
            registrationMode: windowEnabled ? 'WINDOWED' : 'ALWAYS_OPEN',
            ...(windowEnabled && {
              opensAt: membershipDateToUtc(windowStart).toISOString(),
              closesAt: membershipClosingDateToUtc(windowEnd).toISOString(),
            }),
          },
          boardMembers: selectedBoard.map(({ studentId, role, startDate, endDate }) => ({
            studentId, position: role.trim(), startDate, endDate,
          })),
          ...(logoUrl.trim() && { logoUrl: logoUrl.trim() }),
          ...(foundedYear.trim() && { foundedYear: Number(foundedYear) }),
        }),
      })
      if (!response.ok) {
        const body: { message?: string | string[] } = await response.json().catch(() => ({}))
        const detail = Array.isArray(body.message) ? body.message.join(' ') : body.message
        throw new Error(detail || `Unable to save club (${response.status}).`)
      }
      await onCreated()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save club.')
    } finally {
      setSaving(false)
    }
  }

  const summary = [
    classification === 'GENERAL'
      ? 'Every student can join'
      : classification === 'FACULTY_BASED'
        ? `For the faculty of ${faculties.find(({ id }) => id === facultyId)?.name ?? ''}`
        : `For ${majorIds.length} ${majorIds.length === 1 ? 'major' : 'majors'}`,
    windowEnabled && windowStart && windowEnd
      ? `Joining from ${readableDay(windowStart)} to ${readableDay(windowEnd)}`
      : 'Joining at any time',
    `${firstFee} ILS first time, ${renewalFee} ILS to renew`,
    `${selectedBoard.length} board ${selectedBoard.length === 1 ? 'member' : 'members'}`,
  ]

  const stepProps = (number: number) => ({
    'data-step': number,
    hidden: step !== number,
    className: 'anim-rise',
  })
  const choice = (on: boolean) => cx(
    'min-h-11 rounded-full px-[18px] text-[15px] font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose',
    on ? 'bg-plum text-paper' : 'border border-ink/20 hover:border-ink',
  )

  return (
    <Modal open flush size="xl" labelledBy="club-form-title" keepOpen onClose={onClose}>
      <div className="flex h-[104px] items-end gap-4 bg-lilac px-6 sm:h-28 sm:px-8">
        <Mini name="nominee" className="w-[104px] sm:w-[116px]" />
        <h2 id="club-form-title" className="pb-5 font-display text-[34px] leading-none sm:text-[42px]">
          Add a club
        </h2>
      </div>

      <div role="group" aria-label="Steps" className="grid grid-cols-5 gap-2 px-6 pt-4 sm:px-8">
        {STEPS.map((title, index) => {
          const number = index + 1
          const current = number === step
          return (
            <button
              key={title}
              type="button"
              aria-label={title}
              aria-current={current ? 'step' : undefined}
              disabled={saving || number > reached}
              onClick={() => goTo(number)}
              className={cx(
                'min-h-8 rounded text-left text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-rose sm:min-h-11',
                number > reached ? 'text-ink-2' : current ? 'text-ink' : 'text-[#353e57]',
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  'mb-2 block h-1.5 rounded-full transition-colors duration-300',
                  current ? 'bg-rose' : number <= reached ? 'bg-plum' : 'bg-[#e0d8ca]',
                )}
              />
              <span className="max-sm:hidden">{title}</span>
            </button>
          )
        })}
      </div>

      <WindowBody className="pt-2 sm:pt-5">
        <form ref={form} noValidate onSubmit={submit}>
          <p className="mb-1 text-sm font-semibold text-ink-2 sm:hidden">Step {step} of {STEPS.length}</p>

          <fieldset disabled={saving} className="min-w-0">
            <div {...stepProps(1)}>
              <StepTitle>Club details</StepTitle>
              <div className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Club name">
                    <input className={input} required maxLength={150} value={name}
                      onChange={event => change(setName)(event.target.value)} />
                  </AdminField>
                  <AdminField label="Supervisor" optional error={supervisorsError || undefined}>
                    <select className={input} value={supervisorId} disabled={supervisorsLoading}
                      onChange={event => change(setSupervisorId)(event.target.value)}>
                      <option value="">Choose…</option>
                      {supervisors.map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}
                    </select>
                  </AdminField>
                </div>
                <AdminField label="Description">
                  <textarea className={cx(input, 'resize-y py-3')} required rows={3} value={description}
                    onChange={event => change(setDescription)(event.target.value)} />
                </AdminField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Club contact email" hint="For the club itself. Admins sign in with their own accounts.">
                    <input className={input} type="email" required placeholder="name@clubs.uni.edu" value={contactEmail}
                      onChange={event => change(setContactEmail)(event.target.value)} />
                  </AdminField>
                  <AdminField label="Founded year" optional>
                    <input className={input} type="number" min="1800" max="2100" value={foundedYear}
                      onChange={event => change(setFoundedYear)(event.target.value)} />
                  </AdminField>
                </div>
                <ClubImageUpload value={logoUrl} onChange={change(setLogoUrl)} accessToken={accessToken}
                  onBusyChange={setUploading} />
              </div>
            </div>

            <div {...stepProps(2)}>
              <StepTitle>Who can join</StepTitle>
              <div role="radiogroup" aria-label="Who can join" className="grid gap-2.5 sm:grid-cols-3">
                {KINDS.map(([value, title, subtitle]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={classification === value}
                    onClick={() => change(setClassification)(value)}
                    className={cx(
                      'rounded-[18px] border-2 p-4 text-left transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose',
                      classification === value ? 'border-plum bg-lilac' : 'border-ink/15 hover:border-ink/40',
                    )}
                  >
                    <strong className="block">{title}</strong>
                    <span className="text-sm text-[#353e57]">{subtitle}</span>
                  </button>
                ))}
              </div>
              {classification === 'GENERAL' && <p className="mt-4 text-base text-ink-2">Every student can join this club.</p>}
              {classification !== 'GENERAL' && universityDataError && <WindowError>{universityDataError}</WindowError>}
              {classification !== 'GENERAL' && universityDataLoading && (
                <p role="status" className="mt-4 text-ink-2">Loading the faculties and majors…</p>
              )}
              {classification === 'FACULTY_BASED' && (
                <div className="mt-4 max-w-sm">
                  <AdminField label="Which faculty is it for?">
                    <select className={input} value={facultyId}
                      onChange={event => change(setFacultyId)(event.target.value)}>
                      <option value="">Choose a faculty…</option>
                      {faculties.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </AdminField>
                </div>
              )}
              {classification === 'MAJOR_BASED' && (
                <div role="group" aria-label="Which majors can join?" className="mt-4 rounded-[20px] bg-paper p-5">
                  <p className="font-bold">Which majors can join?</p>
                  {faculties.map(faculty => {
                    const own = majors.filter(major => major.facultyId === faculty.id)
                    if (!own.length) return null
                    return (
                      <div key={faculty.id} className="mt-4">
                        <p className="mb-2 text-sm font-semibold text-ink-2">{faculty.name}</p>
                        <div className="flex flex-wrap gap-2">
                          {own.map(major => {
                            const on = majorIds.includes(major.id)
                            return (
                              <button
                                key={major.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => change(setMajorIds)(on
                                  ? majorIds.filter(id => id !== major.id)
                                  : [...majorIds, major.id])}
                                className={choice(on)}
                              >
                                {major.name}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div {...stepProps(3)}>
              <StepTitle>When students can join</StepTitle>
              <div role="group" aria-label="When students can join" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!windowEnabled} onClick={() => change(setWindowEnabled)(false)}
                  className={choice(!windowEnabled)}>Any time</button>
                <button type="button" aria-pressed={windowEnabled} onClick={() => change(setWindowEnabled)(true)}
                  className={choice(windowEnabled)}>Set a window</button>
              </div>
              {windowEnabled && (
                <div className="mt-4 grid max-w-md grid-cols-2 gap-3 sm:gap-4">
                  <AdminField label="Opens">
                    <input className={cx(input, '!px-3')} type="date" value={windowStart}
                      onChange={event => change(setWindowStart)(event.target.value)} />
                  </AdminField>
                  <AdminField label="Closes">
                    <input className={cx(input, '!px-3')} type="date" min={windowStart} value={windowEnd}
                      onChange={event => change(setWindowEnd)(event.target.value)} />
                  </AdminField>
                </div>
              )}
              <div className="mt-7 border-t border-ink/10 pt-6">
                <h4 className="mb-4 font-display text-[30px] leading-tight">Membership fees</h4>
                <div className="grid max-w-md grid-cols-2 gap-3 sm:gap-4">
                  <AdminField label="First time, ILS">
                    <input className={input} type="number" min="0.01" step="0.01" value={firstFee}
                      onChange={event => change(setFirstFee)(event.target.value)} />
                  </AdminField>
                  <AdminField label="Renewal, ILS">
                    <input className={input} type="number" min="0.01" step="0.01" value={renewalFee}
                      onChange={event => change(setRenewalFee)(event.target.value)} />
                  </AdminField>
                </div>
              </div>
            </div>

            <div {...stepProps(4)}>
              <StepTitle>Board members</StepTitle>
              {board.map(member => (
                <div
                  key={member.key}
                  className="grid grid-cols-2 items-start gap-x-2.5 gap-y-3 border-t border-ink/10 py-4 first-of-type:border-t-0 first-of-type:pt-0 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,.95fr)_minmax(0,.95fr)_44px]"
                >
                  <div className="max-sm:col-span-2">
                    <StudentBoardPicker
                      accessToken={accessToken}
                      selected={member.studentId
                        ? { studentId: member.studentId, name: member.name, universityId: member.universityId }
                        : null}
                      onSelect={student => changeMember(member.key, {
                        studentId: student?.studentId ?? '',
                        name: student?.name ?? '',
                        universityId: student?.universityId ?? '',
                      })}
                    />
                  </div>
                  <div className="max-sm:col-span-2">
                    <AdminField label="Role">
                      <input className={input} placeholder="e.g. President" value={member.role}
                        onChange={event => changeMember(member.key, { role: event.target.value })} />
                    </AdminField>
                  </div>
                  <AdminField label="Starts">
                    <input className={cx(input, '!px-3')} type="date" value={member.startDate}
                      onChange={event => changeMember(member.key, { startDate: event.target.value })} />
                  </AdminField>
                  <AdminField label="Ends">
                    <input className={cx(input, '!px-3')} type="date" min={member.startDate} value={member.endDate}
                      onChange={event => changeMember(member.key, { endDate: event.target.value })} />
                  </AdminField>
                  <button
                    type="button"
                    aria-label={member.name ? `Remove ${member.name}` : 'Remove member'}
                    onClick={() => {
                      setError('')
                      setBoard(items => items.filter(item => item.key !== member.key))
                    }}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full font-semibold transition hover:bg-rose-soft focus-visible:outline-3 focus-visible:outline-rose max-sm:col-span-2 sm:mt-[31px]"
                  >
                    <Trash2 size={17} aria-hidden="true" />
                    <span className="sm:hidden">Remove</span>
                  </button>
                </div>
              ))}
              <Pill tone="ghost" onClick={() => {
                const key = nextKey.current++
                setError('')
                setBoard(items => [...items, emptyMember(key)])
              }}>
                <Plus size={16} aria-hidden="true" /> Add board member
              </Pill>
              <div className="mt-5 grid gap-2 rounded-[18px] bg-[#e4ebf7] px-4 py-3.5 text-[15px]">
                <p className="flex gap-2.5">
                  <Banknote size={17} className="mt-[3px] shrink-0" aria-hidden="true" />
                  Board members pay their membership within 72 hours. Their roles become official after that.
                </p>
                <p className="flex gap-2.5">
                  <UserCheck size={17} className="mt-[3px] shrink-0" aria-hidden="true" />
                  Once they qualify, choose who manages the club from the club’s page.
                </p>
              </div>
            </div>

            <div {...stepProps(5)}>
              <StepTitle sub="They help students find the club.">Labels</StepTitle>
              <ClubLabelsPicker titled={false} value={labels} onChange={change(setLabels)} disabled={saving} />
              <div className="mt-7 flex flex-wrap items-center gap-4 rounded-[22px] bg-paper p-4">
                {logoUrl.trim() && (
                  <img src={logoUrl.trim()} alt="" className="h-[92px] w-[132px] rounded-2xl object-cover" />
                )}
                <div className="min-w-0 flex-[1_1_220px]">
                  <p className="break-words font-display text-[28px] leading-tight">{name.trim()}</p>
                  {summary.map(line => <p key={line} className="text-[15px]">{line}</p>)}
                </div>
              </div>
            </div>
          </fieldset>

          {error && <div data-problem><WindowError>{error}</WindowError></div>}

          <WindowFoot>
            {step === 1
              ? <WindowButton key="cancel" tone="ghost" className="sm:mr-auto" disabled={saving} onClick={onClose}>Cancel</WindowButton>
              : <WindowButton key="back" tone="ghost" className="sm:mr-auto" disabled={saving} onClick={() => goTo(step - 1)}>Back</WindowButton>}
            <WindowButton type="submit" disabled={saving}>
              {step < STEPS.length ? 'Next' : saving ? 'Creating…' : 'Create club'}
            </WindowButton>
          </WindowFoot>
        </form>
      </WindowBody>
    </Modal>
  )
}
