import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Award, ChevronDown, FileText, Lock, X } from 'lucide-react'

import type { StudentCvSources } from '../../api/studentCv.types.ts'
import { cvGroupOrder, projectDates, type CvData } from '../../utils/cv/cvDocument'
import { addLanguage, addSkill, cvErrors, cvLimits, type CvErrors, type CvField as FieldName, type CvForm } from '../../utils/cv/cvForm'
import { cx } from '../../utils/uiStyles'
import { Btn } from '../FigmaUI'
import Mini from '../Mini'
import CvField from './CvField'
import { cvInputCls, cvLabelCls } from './cvStyles'
import CvProjects from './CvProjects'
import CvWarning from './CvWarning'

type SectionName = 'you' | 'education' | 'projects' | 'skills' | 'languages'

function Section({ title, status, open, onToggle, children }: {
  title: string
  status: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-[28px] border border-ink/10 bg-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-[72px] w-full items-center gap-3 px-[22px] text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plum"
        >
          <span className="flex-1 font-display text-[27px] leading-none">{title}</span>
          <span className={cx(
            'rounded-full px-3 py-1 text-[13px] font-semibold',
            status === 'To correct' ? 'bg-rose-soft text-[#6e1630]' : status === 'Empty' ? 'bg-paper-2' : 'bg-mint text-[#16342a]',
          )}>{status}</span>
          <ChevronDown size={20} aria-hidden="true" className={cx('transition-transform', open && 'rotate-180')} />
        </button>
      </h2>
      {open && <div className="px-[22px] pb-6 pt-1">{children}</div>}
    </section>
  )
}

function Tags({ tags, onRemove }: { tags: { name: string; note?: string }[]; onRemove: (name: string) => void }) {
  if (tags.length === 0) return null
  return (
    <ul className="mb-3.5 flex flex-wrap gap-2">
      {tags.map(({ name, note }) => (
        <li key={name} className="flex min-w-0 items-center rounded-full bg-lilac py-0.5 pl-3.5 pr-1 text-sm font-semibold text-plum">
          <span className="min-w-0 [overflow-wrap:anywhere]">{name}{note && <span className="ml-1.5 font-medium">{note}</span>}</span>
          <button type="button" aria-label={`Remove ${name}`} onClick={() => onRemove(name)} className="ml-1 grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/50">
            <X size={14} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function AddForm({ onAdd, children }: { onAdd: () => void; children: ReactNode }) {
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); onAdd() }}>
      {children}
      <Btn type="submit" className="min-h-[46px] bg-plum">Add</Btn>
    </form>
  )
}

function AddedForYou({ data, warned }: { data: CvData; warned: boolean }) {
  const groups = cvGroupOrder.filter(name => data.groups[name].length > 0)
  return (
    <aside className="min-w-0 flex-[1_1_340px] rounded-[28px] border border-ink/10 bg-card p-6">
      <h2 className="font-display text-[31px] leading-none">Added for you</h2>
      <p className="mb-3.5 mt-1.5 text-[14.5px] text-ink-2">From your clubs and events.</p>
      {warned && <CvWarning />}
      {groups.length === 0 && (
        <div className="flex items-center gap-3.5">
          <Mini name="telescope" className="w-[104px]" />
          <p>
            <span className="font-display text-2xl">Nothing here yet</span><br />
            <span className="text-[14.5px] text-ink-2">Join a club or go to an event. Your CV works without it too.</span>
          </p>
        </div>
      )}
      {groups.map(name => (
        <div key={name} className="border-t border-ink/10 py-3">
          <h3 className="flex justify-between font-bold">{name}<span className="text-ink-2">{data.groups[name].length}</span></h3>
          <ul className="mt-1">
            {data.groups[name].map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-[3px] text-[14.5px]">
                <span className="inline-flex min-w-0 items-center gap-[7px] [overflow-wrap:anywhere]">
                  {item.title}
                  {item.hasCertificate && (
                    <span role="img" aria-label="With certificate" className="grid size-[22px] shrink-0 place-items-center rounded-full bg-butter">
                      <Award size={13} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[13px] text-ink-2">{item.when}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  )
}

const twoColumns = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-3.5'

export default function CvDetails({
  form, identity, data, warned, toCorrect, problem, projectOpen, onProjectOpen, onChange, onDone,
}: {
  form: CvForm
  identity: StudentCvSources['identity']
  data: CvData
  warned: boolean
  /** What was wrong when the student last tried to go on. */
  toCorrect: CvErrors | null
  /** Why the student could not go on. */
  problem: string | null
  projectOpen: boolean
  onProjectOpen: (open: boolean) => void
  onChange: (form: CvForm) => void
  onDone: () => void
}) {
  const [section, setSection] = useState<SectionName | null>('you')
  const sections = useRef<HTMLDivElement>(null)
  const problemText = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (toCorrect) sections.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
  }, [toCorrect])
  useEffect(() => {
    if (problem && !toCorrect) problemText.current?.scrollIntoView({ block: 'nearest' })
  }, [problem, toCorrect])

  const errors = toCorrect ? cvErrors(form) : {}
  const isWrong = (name: SectionName, found: CvErrors | null) => name === 'education'
    ? Boolean(found?.gpa)
    : name === 'you' && Boolean(found?.contactEmail || found?.linkedInUrl || found?.githubUrl || found?.portfolioUrl)
  const put = (field: FieldName) => (value: string) => onChange({ ...form, [field]: value })
  const field = (name: FieldName) => ({ value: form[name], error: errors[name], onValue: put(name) })

  const added = (count: number) => count ? `${count} added` : 'Empty'
  const filled = (...values: string[]) => values.some(value => value.trim()) ? 'Filled in' : 'Empty'
  const sectionProps = (name: SectionName, status: string) => ({
    status: isWrong(name, errors) ? 'To correct' : status,
    // Stays open while the student is correcting it.
    open: section === name || isWrong(name, toCorrect) || (name === 'projects' && projectOpen),
    onToggle: () => setSection(current => current === name ? null : name),
  })

  return (
    <div className="mt-[26px] flex flex-wrap items-start gap-6">
      <div ref={sections} className="grid min-w-0 max-w-full flex-[1.7_1_520px] grid-cols-[minmax(0,1fr)] gap-3 max-[600px]:basis-full">
        <Section
          title="About you"
          {...sectionProps('you', filled(form.contactEmail, form.phone, form.linkedInUrl, form.githubUrl, form.portfolioUrl, form.summary))}
        >
          <div className={twoColumns}>
            <CvField label="Contact email" type="email" placeholder="you@example.com" maxLength={cvLimits.contactEmail} {...field('contactEmail')} />
            <CvField label="Phone" type="tel" placeholder="+970" maxLength={cvLimits.phone} {...field('phone')} />
            <CvField label="LinkedIn" type="url" placeholder="https://www.linkedin.com/in/your-name" maxLength={cvLimits.url} {...field('linkedInUrl')} />
            <CvField label="GitHub" type="url" placeholder="https://github.com/your-name" maxLength={cvLimits.url} {...field('githubUrl')} />
            <CvField label="Portfolio or website" type="url" placeholder="https://" maxLength={cvLimits.url} className="col-span-full" {...field('portfolioUrl')} />
          </div>
          <label className={cx(cvLabelCls, 'mt-3.5')}>
            A few lines about you
            <textarea
              rows={4}
              value={form.summary}
              maxLength={cvLimits.summary}
              onChange={event => put('summary')(event.target.value)}
              className={cvInputCls}
            />
            <span className="mt-1 block text-right font-medium">{form.summary.length} of {cvLimits.summary}</span>
          </label>
        </Section>

        <Section title="Education" {...sectionProps('education', filled(form.gpa, form.gpaScale, form.graduationDate, form.graduationStatus))}>
          <div className="flex items-center gap-3 rounded-[18px] bg-paper px-[18px] py-3.5">
            <Lock size={17} aria-hidden="true" className="shrink-0 text-ink-2" />
            <p><strong>{identity.majorName}</strong><br /><span className="text-sm text-ink-2">{identity.facultyName}. From the university.</span></p>
          </div>
          <div className={cx(twoColumns, 'mt-3.5')}>
            <CvField label="GPA" inputMode="decimal" placeholder="3.6" maxLength={12} {...field('gpa')} />
            <CvField label="Out of" inputMode="decimal" placeholder="4" maxLength={12} {...field('gpaScale')} />
            <CvField label="Graduation date" type="date" max="9999-12-31" {...field('graduationDate')} />
            <div role="group" aria-label="Graduation" className={cvLabelCls}>
              Graduation
              <div className="mt-1.5 flex gap-1.5">
                {(['EXPECTED', 'GRADUATED'] as const).map(status => {
                  const selected = form.graduationStatus === status
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => put('graduationStatus')(selected ? '' : status)}
                      className={cx('min-h-[46px] rounded-full px-5 text-sm font-semibold', selected ? 'bg-plum text-paper' : 'bg-card text-ink ring-1 ring-inset ring-ink/20 hover:bg-paper-2')}
                    >
                      {status === 'EXPECTED' ? 'Expected' : 'Graduated'}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </Section>

        <Section title="Projects" {...sectionProps('projects', added(form.projects.length))}>
          <CvProjects
            projects={form.projects}
            dates={projectDates}
            open={projectOpen}
            onOpen={onProjectOpen}
            onChange={projects => onChange({ ...form, projects })}
          />
        </Section>

        <Section title="Skills" {...sectionProps('skills', added(form.skills.length))}>
          <Tags
            tags={form.skills.map(name => ({ name }))}
            onRemove={name => onChange({ ...form, skills: form.skills.filter(other => other !== name) })}
          />
          <AddForm onAdd={() => onChange({ ...form, skills: addSkill(form.skills, form.newSkill), newSkill: '' })}>
            <CvField label="Add a skill" maxLength={cvLimits.skill} disabled={form.skills.length >= cvLimits.skills} {...field('newSkill')} className="min-w-0 flex-1" />
          </AddForm>
        </Section>

        <Section title="Languages" {...sectionProps('languages', added(form.languages.length))}>
          <Tags
            tags={form.languages.map(({ name, proficiency }) => ({ name, note: proficiency }))}
            onRemove={name => onChange({ ...form, languages: form.languages.filter(other => other.name !== name) })}
          />
          <AddForm onAdd={() => form.newLanguage.trim() && onChange({
            ...form, languages: addLanguage(form.languages, form.newLanguage, form.newLevel), newLanguage: '', newLevel: '',
          })}>
            <CvField label="Language" maxLength={cvLimits.language} disabled={form.languages.length >= cvLimits.languages} {...field('newLanguage')} className="flex-[1_1_130px]" />
            <CvField label="How well" maxLength={cvLimits.language} placeholder="Very good" {...field('newLevel')} className="flex-[1_1_130px]" />
          </AddForm>
        </Section>

        {problem && <p ref={problemText} role="alert" className="mt-2 rounded-[22px] bg-rose-soft px-5 py-3.5 font-semibold text-[#6e1630]">{problem}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-3.5">
          <Btn v="rose" className="min-h-[52px] px-7 text-base" onClick={onDone}><FileText size={18} aria-hidden="true" /> Make my CV</Btn>
          <span className="text-[14.5px] text-ink-2">Your details are saved for next time.</span>
        </div>
      </div>

      <AddedForYou data={data} warned={warned} />
    </div>
  )
}
