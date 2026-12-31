import type { ReactNode } from 'react'
import { FileText, Pencil, Plus, X } from 'lucide-react'

import {
  UNIVERSITY, cvGroupOrder, cvLineNames, languageId, skillId, withoutLines, type CvData, type CvItem,
} from '../../utils/cv/cvDocument'
import { Btn } from '../FigmaUI'
import CvWarning from './CvWarning'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 mt-6 text-[.84em] font-bold uppercase tracking-[.1em] text-rose">{title}</h2>
      {children}
    </section>
  )
}

function Line({ item, onRemove }: { item: Pick<CvItem, 'id' | 'title' | 'place' | 'when' | 'extra'>; onRemove: (id: string) => void }) {
  return (
    <li className="group relative pr-[2.6em] [overflow-wrap:anywhere]">
      <div className="flex flex-wrap justify-between gap-x-4">
        <strong>{item.title}</strong><span className="text-ink-2">{item.when}</span>
      </div>
      {item.place && <p className="text-ink-2">{item.place}</p>}
      {item.extra && <p>{item.extra}</p>}
      <button
        type="button"
        aria-label={`Take out ${item.title}`}
        title={`Take out ${item.title}`}
        onClick={() => onRemove(item.id)}
        className="absolute -top-0.5 right-0 grid size-7 place-items-center rounded-full bg-rose-soft text-[#6e1630] transition-opacity after:absolute after:-inset-2 focus-visible:opacity-100 md:opacity-50 md:group-hover:opacity-100"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </li>
  )
}

function Word({ id, name, note, onRemove }: { id: string; name: string; note?: string; onRemove: (id: string) => void }) {
  return (
    <li className="inline-flex items-center gap-1 [overflow-wrap:anywhere]">
      <span>{note === undefined ? name : <><strong>{name}</strong> {note}</>}</span>
      <button type="button" aria-label={`Take out ${name}`} title={`Take out ${name}`} onClick={() => onRemove(id)} className="grid size-7 shrink-0 place-items-center rounded-full text-rose opacity-70 hover:bg-rose-soft hover:opacity-100">
        <X size={11} aria-hidden="true" />
      </button>
    </li>
  )
}

export default function CvCheck({ data, removed, warned, onToggle, onEdit, onGenerate }: {
  data: CvData
  removed: ReadonlySet<string>
  warned: boolean
  onToggle: (id: string) => void
  onEdit: () => void
  onGenerate: () => void
}) {
  const shown = withoutLines(data, removed)
  const takenOut = [...cvLineNames(data)].filter(([id]) => removed.has(id))
  const contact = [shown.email, shown.phone, ...shown.links].filter(Boolean)
  const lines = (title: string, items: CvItem[]) => items.length > 0 && (
    <Part key={title} title={title}>
      <ul className="grid gap-2.5">{items.map(item => <Line key={item.id} item={item} onRemove={onToggle} />)}</ul>
    </Part>
  )

  return (
    <div className="mt-[26px] flex flex-wrap items-start gap-6">
      <div className="min-w-0 max-w-full flex-[2.2_1_600px] max-[700px]:basis-full">
        {warned && <CvWarning />}
        <article aria-label="Preview of your CV" className="overflow-hidden rounded-md bg-white text-[15.5px] leading-[1.45] text-ink shadow-[0_24px_60px_-30px_#121a2e80] max-sm:text-sm">
          <header className="bg-plum px-[clamp(20px,5vw,50px)] pb-[34px] pt-10 text-white [overflow-wrap:anywhere]">
            <p className="font-display text-[3em] leading-none">{shown.name}</p>
            <p className="mt-2 font-semibold text-butter">{shown.major}</p>
            <ul className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[.92em]">{contact.map(text => <li key={text}>{text}</li>)}</ul>
          </header>
          <div className="px-[clamp(20px,5vw,50px)] pb-12 pt-4">
            {shown.summary && <Part title="Profile"><p dir="auto" className="[overflow-wrap:anywhere]">{shown.summary}</p></Part>}
            {shown.education && (
              <Part title="Education">
                <ul>
                  <Line
                    onRemove={onToggle}
                    item={{
                      id: shown.education.id, title: shown.major, place: `${shown.faculty}, ${UNIVERSITY}`,
                      when: shown.education.graduation, extra: shown.education.gpa,
                    }}
                  />
                </ul>
              </Part>
            )}
            {cvGroupOrder.slice(0, 2).map(name => lines(name, shown.groups[name]))}
            {lines('Projects', shown.projects)}
            {cvGroupOrder.slice(2).map(name => lines(name, shown.groups[name]))}
            {shown.skills.length > 0 && (
              <Part title="Skills">
                <ul className="flex flex-wrap gap-x-3">{shown.skills.map(name => <Word key={name} id={skillId(name)} name={name} onRemove={onToggle} />)}</ul>
              </Part>
            )}
            {shown.languages.length > 0 && (
              <Part title="Languages">
                <ul className="flex flex-wrap gap-x-3">{shown.languages.map(({ name, level }) => <Word key={name} id={languageId(name)} name={name} note={level} onRemove={onToggle} />)}</ul>
              </Part>
            )}
          </div>
        </article>
      </div>

      <aside className="sticky top-24 grid min-w-0 flex-[1_1_300px] gap-3.5 max-[760px]:static max-[760px]:-order-1">
        <div className="rounded-[28px] bg-butter p-[22px]">
          <h2 className="font-display text-[27px] leading-none">All good?</h2>
          <p className="mb-3.5 mt-1.5 text-[14.5px]">Next, pick an official template.</p>
          <Btn v="rose" className="min-h-[52px] w-full text-base" onClick={onGenerate}><FileText size={17} aria-hidden="true" /> Generate my CV</Btn>
        </div>
        <div className="rounded-[28px] border border-ink/10 bg-card p-[22px]">
          <h2 className="font-display text-[27px] leading-none">Taken out</h2>
          {takenOut.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {takenOut.map(([id, name]) => (
                <li key={id} className="min-w-0">
                  <button type="button" aria-label={`Put back ${name}`} onClick={() => onToggle(id)} className="flex min-h-11 items-center gap-1.5 rounded-full bg-paper-2 px-3.5 text-left text-sm font-semibold [overflow-wrap:anywhere] hover:bg-lilac">
                    <Plus size={14} aria-hidden="true" className="shrink-0" /> {name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2.5 text-[14.5px] text-ink-2">Press the cross beside a line to leave it out of this CV. It stays on your profile.</p>
        </div>
        <Btn v="ghost" className="min-h-11" onClick={onEdit}><Pencil size={16} aria-hidden="true" /> Edit my details</Btn>
      </aside>
    </div>
  )
}
