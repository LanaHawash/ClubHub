import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'

import type { StudentCvProject } from '../../api/studentCv.types.ts'
import type { CvItem } from '../../utils/cv/cvDocument'
import {
  cvLimits, emptyProject, projectErrors, toProject, toProjectForm, type CvProjectForm,
} from '../../utils/cv/cvForm'
import { Btn } from '../FigmaUI'
import Mini from '../Mini'
import CvField from './CvField'
import { cvInputCls, cvLabelCls } from './cvStyles'

function ProjectForm({ start, onSave, onCancel }: {
  start: CvProjectForm
  onSave: (form: CvProjectForm) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState(start)
  const [tried, setTried] = useState(false)
  const found = projectErrors(form)
  const errors = tried ? found : {}
  const put = (field: keyof CvProjectForm) => (value: string) => setForm(current => ({ ...current, [field]: value }))

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault()
        if (Object.keys(found).length > 0) setTried(true)
        else onSave(form)
      }}
      className="anim-rise rounded-[20px] bg-paper p-[18px]"
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-3.5">
        <CvField label="Name of the project" value={form.title} maxLength={cvLimits.title} error={errors.title} onValue={put('title')} autoFocus />
        <CvField label="Link" type="url" placeholder="https://" value={form.projectUrl} maxLength={cvLimits.url} error={errors.projectUrl} onValue={put('projectUrl')} />
        <CvField label="Started" type="date" max="9999-12-31" value={form.startDate} onValue={put('startDate')} />
        <CvField label="Finished" type="date" max="9999-12-31" value={form.endDate} disabled={form.ongoing} error={errors.endDate} onValue={put('endDate')} />
      </div>
      <label className="mt-3 flex min-h-11 items-center gap-2.5 font-semibold">
        <input
          type="checkbox"
          checked={form.ongoing}
          onChange={event => setForm(current => ({ ...current, ongoing: event.target.checked, endDate: '' }))}
          className="size-5 accent-plum"
        />
        I am still working on it
      </label>
      <label className={`${cvLabelCls} mt-2`}>
        What you did
        <textarea
          rows={3}
          value={form.description}
          maxLength={cvLimits.description}
          onChange={event => put('description')(event.target.value)}
          className={cvInputCls}
        />
      </label>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <Btn type="submit" className="min-h-11 bg-plum">{start.title ? 'Save my project' : 'Add to my projects'}</Btn>
        <Btn v="ghost" className="min-h-11" onClick={onCancel}>Cancel</Btn>
      </div>
    </form>
  )
}

export default function CvProjects({ projects, dates, open, onOpen, onChange }: {
  projects: StudentCvProject[]
  dates: (project: StudentCvProject) => CvItem['when']
  open: boolean
  onOpen: (open: boolean) => void
  onChange: (projects: StudentCvProject[]) => void
}) {
  const [editing, setEditing] = useState<StudentCvProject | null>(null)

  function start(project: StudentCvProject | null) {
    setEditing(project)
    onOpen(true)
  }

  if (open) {
    return (
      <ProjectForm
        start={editing ? toProjectForm(editing) : emptyProject}
        onCancel={() => onOpen(false)}
        onSave={form => {
          const project = toProject(editing?.id ?? crypto.randomUUID(), form)
          onChange(editing ? projects.map(other => other.id === project.id ? project : other) : [...projects, project])
          onOpen(false)
        }}
      />
    )
  }

  const round = 'grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-plum'
  return (
    <>
      {projects.length === 0 && (
        <div className="flex items-center gap-4">
          <Mini name="dust" className="w-24" />
          <p><span className="font-display text-2xl">No projects yet</span><br /><span className="text-ink-2">A course project counts.</span></p>
        </div>
      )}
      <ul className="divide-y divide-ink/10">
        {projects.map(project => (
          <li key={project.id} className="flex items-center gap-1.5 py-2.5">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p className="font-bold">{project.title}</p>
              <p className="text-sm text-ink-2">{dates(project)}</p>
            </div>
            <button type="button" aria-label={`Edit ${project.title}`} onClick={() => start(project)} className={round}>
              <Pencil size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${project.title}`}
              onClick={() => onChange(projects.filter(other => other.id !== project.id))}
              className={`${round} text-rose`}
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {projects.length < cvLimits.projects && (
        <Btn v="ghost" className="mt-3.5 min-h-11" onClick={() => start(null)}><Plus size={16} aria-hidden="true" /> Add a project</Btn>
      )}
    </>
  )
}
