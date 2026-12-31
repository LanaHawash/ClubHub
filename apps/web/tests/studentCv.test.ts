import assert from 'node:assert/strict'
import test from 'node:test'

import type { StudentCvContent, StudentCvSources } from '../src/api/studentCv.types.ts'
import { buildCvData, cvLineNames, withoutLines } from '../src/utils/cv/cvDocument.ts'
import {
  addLanguage, addSkill, cvErrors, emptyProject, projectErrors, toCvContent, toCvForm, toProject,
} from '../src/utils/cv/cvForm.ts'
import { parseFontFaces } from '../src/utils/cv/cvPdf.ts'
import { cvBlocks, cvTemplateIds, splitIntoPages } from '../src/utils/cv/cvTemplates.ts'
import { cvWordFiles } from '../src/utils/cv/cvWord.ts'
import { buildTrueTypeFont } from '../src/utils/cv/trueTypeFont.ts'

const empty: StudentCvContent = {
  schemaVersion: 2, personalDetails: {}, education: {}, projects: [], skills: [], languages: [],
}

const content: StudentCvContent = {
  ...empty,
  personalDetails: { contactEmail: 'a@example.com', linkedInUrl: 'https://www.linkedin.com/in/a-b/', summary: 'Likes <b> & "c".' },
  education: { gpa: 3.6, gpaScale: 4, graduationDate: '2028-06-15', graduationStatus: 'EXPECTED' },
  projects: [{ id: 'p1', title: 'Pot', startDate: '2026-02-01', ongoing: true, description: 'Waters itself.' }],
  skills: ['Python'],
  languages: [{ name: 'Arabic', proficiency: 'Native' }],
}

const sources: StudentCvSources = {
  identity: { fullName: 'Test Student', universityEmail: 'x', majorName: 'Physics', facultyName: 'Faculty of Science' },
  warnings: [],
  achievements: [
    { kind: 'BOARD_APPOINTMENT', category: 'LEADERSHIP', evidence: { sourceId: 'b1', clubName: 'Chess', position: 'VICE_PRESIDENT', startDate: '2026-09-01', endDate: null, ongoing: true } },
    { kind: 'EVENT_ACHIEVEMENT', category: 'PROFESSIONAL_DEVELOPMENT', evidence: { registrationId: 'r1', eventTitle: 'Soldering', eventCategory: 'WORKSHOP', clubName: 'IEEE', participationType: 'ATTENDEE', startDate: '2026-12-28', endDate: '2026-12-29', certificate: { issuedAt: '2026-12-30T10:00:00.000Z' } } },
  ],
}

const form = (values: Partial<ReturnType<typeof toCvForm>>) => ({ ...toCvForm(empty), ...values })

test('a CV form saves what was loaded, and leaves empty boxes out', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(toCvContent(toCvForm(content)))), content)
  assert.deepEqual(JSON.parse(JSON.stringify(toCvContent(form({ phone: '  ', summary: ' hi\u0000 ' })))), {
    ...empty, personalDetails: { summary: 'hi' },
  })
})

test('a skill or language still in its box is saved too', () => {
  const saved = toCvContent(form({ newSkill: 'Chess', newLanguage: 'French', newLevel: 'Good' }))
  assert.deepEqual([saved.skills, saved.languages], [['Chess'], [{ name: 'French', proficiency: 'Good' }]])
})

test('wrong details are caught before they are sent', () => {
  assert.deepEqual(cvErrors(toCvForm(content)), {})
  assert.ok(cvErrors(form({ contactEmail: 'nope' })).contactEmail)
  for (const link of ['linkedin.com/in/a', 'http://www.linkedin.com/in/a', 'https://linkedin.com/company/a', 'https://evil.com/in/a']) {
    assert.ok(cvErrors(form({ linkedInUrl: link })).linkedInUrl, link)
  }
  for (const link of ['https://github.com/a/b', 'https://github.com/-a', 'https://gitlab.com/a']) {
    assert.ok(cvErrors(form({ githubUrl: link })).githubUrl, link)
  }
  assert.ok(cvErrors(form({ portfolioUrl: 'javascript:alert(1)' })).portfolioUrl)
  for (const [gpa, gpaScale] of [['3', ''], ['', '4'], ['5', '4'], ['0', '0'], ['x', '4']]) {
    assert.ok(cvErrors(form({ gpa, gpaScale })).gpa, `${gpa}/${gpaScale}`)
  }
  assert.deepEqual(cvErrors(form({ gpa: '3,6', gpaScale: '4' })), {})
})

test('projects need a name and dates in order', () => {
  assert.ok(projectErrors(emptyProject).title)
  assert.ok(projectErrors({ ...emptyProject, title: 'a', startDate: '2026-02-01', endDate: '2026-01-01' }).endDate)
  assert.equal(toProject('1', { ...emptyProject, title: ' a ', endDate: '2026-01-01', ongoing: true }).endDate, undefined)
})

test('the same skill or language is not added twice', () => {
  assert.deepEqual(addSkill(['Python'], ' python '), ['Python'])
  assert.deepEqual(addLanguage([{ name: 'Arabic' }], 'ARABIC', ''), [{ name: 'Arabic' }])
})

test('the CV gathers club life and leaves out the lines taken out', () => {
  const data = buildCvData(sources, content)
  assert.equal(data.groups.Leadership[0].title, 'Vice president')
  assert.deepEqual(
    [data.groups['Professional development'][0].when, data.groups['Professional development'][0].months],
    ['28 to 29 Dec 2026', '12/2026'])
  assert.equal(data.groups['Professional development'][0].extra, 'Certificate issued 30 Dec 2026')
  assert.equal(data.projects[0].when, 'Feb 2026 to now')

  const ids = [...cvLineNames(data).keys()]
  assert.equal(new Set(ids).size, 6)
  const nothing = withoutLines(data, new Set(ids))
  assert.deepEqual(cvBlocks('harvard', nothing), [])
  assert.deepEqual(cvBlocks('modern', nothing).map(block => block.kind), ['heading', 'text'])
})

test('Harvard has no summary and every other template does', () => {
  const data = buildCvData(sources, content)
  for (const template of cvTemplateIds) {
    assert.equal(JSON.stringify(cvBlocks(template, data)).includes('Likes'), template !== 'harvard', template)
  }
})

test('pages never overflow and never end with a heading', () => {
  const blocks = Array.from({ length: 40 }, (_, i) => ({ top: i * 50, bottom: i * 50 + 45, keepWithNext: i % 5 === 0 }))
  const pages = splitIntoPages(blocks, 1000, 80)
  assert.deepEqual(pages.flat(), blocks.map((_, i) => i))
  pages.forEach((page, n) => {
    const start = n === 0 ? 0 : blocks[page[0]].top - 80
    assert.ok(blocks[page.at(-1)!].bottom - start <= 1000)
    if (n < pages.length - 1) assert.equal(blocks[page.at(-1)!].keepWithNext, false)
  })
  assert.deepEqual(splitIntoPages([], 1000, 80), [[]])
})

test('Word files escape what the student typed', () => {
  const data = buildCvData(sources, content)
  for (const template of cvTemplateIds) {
    const xml = cvWordFiles(template, data)['word/document.xml']
    assert.ok(xml.includes('Test Student'))
    assert.ok(!xml.includes('<b> &'))
    if (template !== 'harvard') assert.ok(xml.includes('Likes &lt;b&gt; &amp; &quot;c&quot;.'))
  }
})

test('font files are read from a style sheet and written as TrueType', () => {
  assert.deepEqual(
    parseFontFaces("@font-face { src: url(https://x/a.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131; }"),
    [{ url: 'https://x/a.woff2', ranges: [[0, 255], [0x131, 0x131]] }])
  const triangle = { advanceWidth: 600, commands: [
    { command: 'moveTo', args: [0, 0] }, { command: 'lineTo', args: [500, 0] },
    { command: 'quadraticCurveTo', args: [250, 700, 0, 0] }, { command: 'closePath', args: [] },
  ] }
  const bytes = buildTrueTypeFont([triangle, { advanceWidth: 250, commands: [] }], { unitsPerEm: 1000, ascent: 800, descent: -200 })
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  assert.equal(view.getUint32(0), 0x00010000)
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0
  assert.equal(sum, 0xb1b0afba)
})
