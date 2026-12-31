import { UNIVERSITY, type CvData, type CvGroupName, type CvItem } from './cvDocument.ts'

export type CvTemplateId = 'ieee' | 'harvard' | 'europass' | 'modern'

export type CvBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'label'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'row'; label: string; text: string }
  | { kind: 'item'; when: string; title: string; place: string; extra: string; byYear?: boolean }

export const cvTemplates: Record<CvTemplateId, { name: string; source: string; numbered: boolean }> = {
  ieee: { name: 'IEEE', source: 'From the resume template on ieee.org', numbered: true },
  harvard: { name: 'Harvard', source: 'From the Harvard College engineering example', numbered: false },
  europass: { name: 'Europass', source: 'The European Union layout', numbered: true },
  modern: { name: 'ClubHub Modern', source: 'Our own look', numbered: true },
}

export const cvTemplateIds = Object.keys(cvTemplates) as CvTemplateId[]

/** Puts the same facts under each template's own headings, in its own order. */
export function cvBlocks(template: CvTemplateId, data: CvData): CvBlock[] {
  const blocks: CvBlock[] = []
  const { education, summary, projects } = data
  const from = (...names: CvGroupName[]) => names.flatMap(name => data.groups[name])
  const skills = data.skills.join(', ')
  const languages = data.languages.map(({ name, level }) => level ? `${name} (${level})` : name).join(', ')

  // A very long list becomes several blocks, so it can run on to the next page.
  const text = (value: string): CvBlock[] =>
    (value.match(/.{1,1200}(?:\s|$)|.{1,1200}/gs) ?? []).map(part => ({ kind: 'text', text: part.trim() }))
  const items = (list: CvItem[]): CvBlock[] => list.map(item => ({
    kind: 'item',
    when: template === 'ieee' ? item.months : item.when.replace(/now$/, 'present'),
    title: item.title,
    place: item.place,
    extra: item.extra,
  }))
  const section = (heading: string, content: CvBlock[]) => {
    if (content.length) blocks.push({ kind: 'heading', text: heading }, ...content)
  }

  if (template === 'ieee') {
    if (skills) blocks.push({ kind: 'label', text: 'SPECIALTIES' }, ...text(skills))
    if (summary) blocks.push({ kind: 'label', text: 'SUMMARY' }, ...text(summary))
    section('Education', education ? [{
      kind: 'item',
      byYear: education.year !== '',
      when: education.year,
      title: [data.major, education.gpa].filter(Boolean).join(', '),
      place: `${UNIVERSITY}, ${data.faculty}`,
      extra: education.graduation,
    }] : [])
    section('Experience', items(from('Leadership', 'Organizing')))
    section('Significant Performance', items([...projects, ...from('Competitions')]))
    section('Professional Organizations and Honorary Societies', items(from('Activities and memberships')))
    section('Continuing Education', items(from('Professional development')))
    section('Volunteering and Community', items(from('Volunteering', 'Community')))
    section('Languages', text(languages))
    return blocks
  }

  const study = [data.major, education?.gpa].filter(Boolean).join('. ')
  const educationItem = (title: string, place: string, when: string): CvBlock[] =>
    education ? [{ kind: 'item', when, title, place, extra: '' }] : []

  if (template === 'harvard') {
    section('Education', educationItem(UNIVERSITY, study, education?.graduationDate || education?.graduation || ''))
    section('Experience', items(from('Organizing')))
    section('Leadership and Activities', items(from('Leadership', 'Competitions', 'Volunteering', 'Community', 'Activities and memberships')))
    section('Professional Development', items(from('Professional development')))
    const row = (label: string, value: string): CvBlock[] => value ? [{ kind: 'row', label, text: value }] : []
    section('Projects and Skills', [
      ...projects.flatMap((project, i) =>
        row(i ? '' : 'Projects:', [project.title, project.place].filter(Boolean).join(': '))),
      ...row('Skills:', skills),
      ...row('Languages:', languages),
    ])
    return blocks
  }

  const degree = educationItem(study, `${UNIVERSITY}, ${data.faculty}`, education?.graduation ?? '')

  if (template === 'europass') {
    section('ABOUT ME', text(summary))
    section('EDUCATION AND TRAINING', [...degree, ...items(from('Professional development'))])
    section('LANGUAGE SKILLS', text(languages))
    section('SKILLS', text(data.skills.join('  |  ')))
    section('MANAGEMENT AND LEADERSHIP SKILLS', items(from('Leadership', 'Organizing')))
    section('PROJECTS', items(projects))
    section('HONOURS AND AWARDS', items(from('Competitions')))
    section('VOLUNTEERING', items(from('Volunteering', 'Community')))
    section('NETWORKS AND MEMBERSHIPS', items(from('Activities and memberships')))
    return blocks
  }

  section('Profile', text(summary))
  section('Education', degree)
  for (const name of ['Leadership', 'Organizing'] as const) section(name, items(from(name)))
  section('Projects', items(projects))
  for (const name of ['Professional development', 'Competitions', 'Volunteering', 'Community', 'Activities and memberships'] as const) {
    section(name, items(from(name)))
  }
  section('Skills', text(skills))
  section('Languages', text(languages))
  return blocks
}

export type MeasuredBlock = { top: number; bottom: number; keepWithNext: boolean }

/**
 * Splits measured blocks into pages. `bottom` is where the writing area of a
 * page ends, and `top` is where it starts on every page after the first.
 */
export function splitIntoPages(blocks: MeasuredBlock[], bottom: number, top: number): number[][] {
  const pages: number[][] = []
  let page: number[] = []
  let start = 0

  blocks.forEach((block, i) => {
    if (block.bottom - start > bottom && page.length > 0) {
      // A heading never stays alone at the bottom of a page.
      const moved: number[] = []
      while (page.length > 1 && blocks[page.at(-1)!].keepWithNext) moved.unshift(page.pop()!)
      pages.push(page)
      page = moved
      start = blocks[page[0] ?? i].top - top
    }
    page.push(i)
  })
  if (page.length > 0 || pages.length === 0) pages.push(page)
  return pages
}
