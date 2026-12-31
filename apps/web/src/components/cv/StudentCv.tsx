import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

import { EventApiError } from '../../api/events'
import { getStudentCv, getStudentCvSources, saveStudentCv } from '../../api/studentCv'
import type { StudentCvDraft, StudentCvSources } from '../../api/studentCv.types.ts'
import { buildCvData, withoutLines } from '../../utils/cv/cvDocument'
import { cvErrors, toCvContent, toCvForm, type CvErrors, type CvForm } from '../../utils/cv/cvForm'
import { cx } from '../../utils/uiStyles'
import { useConfirmation } from '../ConfirmationProvider'
import { Btn } from '../FigmaUI'
import Mini, { type MiniName } from '../Mini'
import CvBusy from './CvBusy'
import CvCheck from './CvCheck'
import CvDetails from './CvDetails'
import CvResult from './CvResult'

type Step = 1 | 2 | 3

const steps: { step: Step; name: string; title: string; mini: MiniName }[] = [
  { step: 1, name: 'Your details', title: 'Your details', mini: 'writer' },
  { step: 2, name: 'Check it', title: 'Check it first', mini: 'writer' },
  { step: 3, name: 'Your CV', title: 'Your CV', mini: 'finished' },
]

function StepTitle({ mini, children }: { mini: MiniName; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <div className="mt-[22px] flex items-end gap-[22px] border-b-2 border-ink">
      <h1 ref={ref} tabIndex={-1} className="min-w-0 flex-1 pb-4 font-display text-[clamp(44px,6vw,60px)] leading-none outline-none">{children}</h1>
      <Mini name={mini} className="w-28" />
    </div>
  )
}

const contentOf = (form: CvForm) => JSON.stringify(toCvContent(form))

export default function StudentCv({ accessToken, startAt, onClose }: {
  accessToken: string
  startAt: Step
  onClose: () => void
}) {
  const confirm = useConfirmation()
  const [step, setStep] = useState<Step>(startAt)
  const [draft, setDraft] = useState<StudentCvDraft | null>(null)
  const [sources, setSources] = useState<StudentCvSources | null>(null)
  const [form, setForm] = useState<CvForm | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<'conflict' | string | null>(null)
  const [toCorrect, setToCorrect] = useState<CvErrors | null>(null)
  const [projectOpen, setProjectOpen] = useState(false)
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getStudentCv(accessToken, controller.signal),
      getStudentCvSources(accessToken, controller.signal),
    ]).then(([newDraft, newSources]) => {
      if (controller.signal.aborted) return
      setDraft(newDraft)
      setSources(newSources)
      setForm(toCvForm(newDraft.content))
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [accessToken, attempt])

  const changed = Boolean(draft && form && contentOf(form) !== contentOf(toCvForm(draft.content)))

  function reload() {
    setFailed(false)
    setProblem(null)
    setToCorrect(null)
    setProjectOpen(false)
    setForm(null)
    setAttempt(current => current + 1)
  }

  async function goTo(next: Step) {
    if (busy || !draft || !form || next === step) return
    if (step === 1) {
      if (projectOpen) {
        setProblem('Add your project first, or cancel it.')
        return
      }
      const errors = cvErrors(form)
      if (Object.keys(errors).length > 0) {
        setToCorrect(errors)
        setProblem('Something needs correcting first.')
        return
      }
    }

    setProblem(null)
    if (next !== 1) {
      setBusy(true)
      try {
        if (step === 1 && (changed || !draft.exists)) {
          const saved = await saveStudentCv(accessToken, draft.version, toCvContent(form))
          setDraft(saved)
          setForm(toCvForm(saved.content))
        }
        setSources(await getStudentCvSources(accessToken))
      } catch (error) {
        const conflict = error instanceof EventApiError && error.code === 'STUDENT_CV_VERSION_CONFLICT'
        if (conflict) window.scrollTo(0, 0)
        setProblem(conflict ? 'conflict'
          : step === 1 ? 'Your details were not saved. Please try again.' : 'Your CV was not made. Please try again.')
        return
      } finally {
        setBusy(false)
      }
    }
    setToCorrect(null)
    setStep(next)
    window.scrollTo(0, 0)
  }

  async function close() {
    if ((changed || projectOpen) && !await confirm('Your latest changes to your CV are not saved yet.', {
    kind: 'ask',
    character: 'writer',
    title: 'Leave without saving?',
    cancelLabel: 'Stay here',
    confirmLabel: 'Leave',
  })) return
    onClose()
  }

  function toggleLine(id: string) {
    setRemoved(current => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const { title, mini } = steps[step - 1]
  const data = draft && sources && buildCvData(sources, draft.content)
  const ready = Boolean(data && form)

  return (
    <main className="mx-auto max-w-[1296px] px-[clamp(14px,3vw,40px)] pb-[90px] pt-[30px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3.5">
        <Btn v="ghost" className="min-h-11" onClick={() => void close()}><ArrowLeft size={17} aria-hidden="true" /> My profile</Btn>
        <div role="group" aria-label="Steps" className="flex flex-wrap gap-2 md:ml-auto">
          {steps.map(({ step: number, name }) => (
            <button
              key={number}
              type="button"
              aria-current={step === number ? 'step' : undefined}
              disabled={busy || !ready}
              onClick={() => void goTo(number)}
              className={cx(
                'min-h-11 rounded-full px-5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum max-sm:px-3.5',
                step === number ? 'bg-plum text-paper' : 'bg-card text-ink ring-1 ring-inset ring-ink/20 hover:bg-paper-2',
              )}
            >
              {number}. {name}
            </button>
          ))}
        </div>
      </div>

      <StepTitle key={step} mini={mini}>{title}</StepTitle>

      {problem === 'conflict' ? (
        <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-rose-soft px-5 py-4 text-[#6e1630]">
          <p><strong>You changed these details somewhere else.</strong><br />Load the newest ones first, so nothing gets lost.</p>
          <Btn className="min-h-11 bg-plum" onClick={reload}>Load the newest</Btn>
        </div>
      ) : problem && step !== 1 && (
        <p role="alert" className="mt-5 rounded-[22px] bg-rose-soft px-5 py-4 font-semibold text-[#6e1630]">{problem}</p>
      )}

      {failed ? (
        <div role="alert" className="mt-[26px] flex flex-wrap items-center gap-6 rounded-[28px] border border-ink/10 bg-card p-[30px]">
          <Mini name="purse" className="w-[150px]" />
          <div className="flex-[1_1_260px]">
            <p className="font-display text-[34px] leading-none">Your CV did not load</p>
            <p className="mb-4 mt-2 text-ink-2">What you typed before is still saved.</p>
            <Btn className="min-h-11 bg-plum" onClick={reload}>Try again</Btn>
          </div>
        </div>
      ) : !data || !form ? (
        <p role="status" className="mt-[26px] font-semibold">Loading your CV…</p>
      ) : busy ? <CvBusy /> : step === 1 ? (
        <CvDetails
          form={form}
          identity={sources!.identity}
          data={data}
          warned={sources!.warnings.length > 0}
          toCorrect={toCorrect}
          projectOpen={projectOpen}
          problem={problem === 'conflict' ? null : problem}
          onProjectOpen={open => {
            setProjectOpen(open)
            setProblem(null)
          }}
          onChange={newForm => {
            setForm(newForm)
            setProblem(current => current === 'conflict' ? current : null)
          }}
          onDone={() => void goTo(2)}
        />
      ) : step === 2 ? (
        <CvCheck
          data={data}
          removed={removed}
          warned={sources!.warnings.length > 0}
          onToggle={toggleLine}
          onEdit={() => void goTo(1)}
          onGenerate={() => void goTo(3)}
        />
      ) : (
        <CvResult data={withoutLines(data, removed)} onEdit={() => void goTo(2)} />
      )}
    </main>
  )
}
