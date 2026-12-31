import { UNIVERSITY, UNIVERSITY_CITY, type CvData } from './cvDocument.ts'
import { cvBlocks, cvTemplates, type CvBlock, type CvTemplateId } from './cvTemplates.ts'

// Word measures type in half points, and everything else in twentieths of a point.
const PAGE_WIDTH = 11906
const PAGE_HEIGHT = 16838

type Look = { font: string; size: number; side: number; top: number; color: string; muted: string }

const looks: Record<CvTemplateId, Look> = {
  ieee: { font: 'Garamond', size: 22, side: 1410, top: 925, color: '000000', muted: '000000' },
  harvard: { font: 'Calibri', size: 22, side: 1190, top: 795, color: '000000', muted: '000000' },
  europass: { font: 'Arial', size: 20, side: 1065, top: 740, color: '3F3F3F', muted: '3F3F3F' },
  modern: { font: 'Calibri', size: 21, side: 1120, top: 745, color: '121A2E', muted: '4F5871' },
}

const escapeXml = (value: string) => value
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const rightToLeft = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/

type RunStyle = { bold?: boolean; size?: number; color?: string; font?: string; caps?: boolean }

function run(text: string, { bold, size, color, font, caps }: RunStyle = {}) {
  if (!text) return ''
  const style = [
    font && `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>`,
    bold && '<w:b/><w:bCs/>',
    caps && '<w:caps/>',
    color && `<w:color w:val="${color}"/>`,
    caps && '<w:spacing w:val="18"/>',
    size && `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
    rightToLeft.test(text) && '<w:rtl/>',
  ].filter(Boolean).join('')
  const content = text.split('\t').map(part => `<w:t xml:space="preserve">${escapeXml(part)}</w:t>`).join('<w:tab/>')
  return `<w:r>${style && `<w:rPr>${style}</w:rPr>`}${content}</w:r>`
}

type ParagraphStyle = {
  before?: number
  after?: number
  align?: 'center' | 'right'
  line?: string
  tab?: number
  indent?: { left: number; hanging: number }
  heading?: boolean
  keepWithNext?: boolean
  bidi?: boolean
}

function paragraph(content: string, style: ParagraphStyle = {}) {
  const { before = 0, after = 0, align, line, tab, indent, heading, keepWithNext, bidi } = style
  return `<w:p><w:pPr>${[
    heading && '<w:pStyle w:val="Heading1"/>',
    (heading || keepWithNext) && '<w:keepNext/>',
    '<w:keepLines/>',
    line && `<w:pBdr><w:bottom w:val="single" w:sz="${line === '000000' ? 12 : 6}" w:space="1" w:color="${line}"/></w:pBdr>`,
    tab && `<w:tabs><w:tab w:val="${tab > 5000 ? 'right' : 'left'}" w:pos="${tab}"/></w:tabs>`,
    bidi && '<w:bidi/>',
    `<w:spacing w:before="${before}" w:after="${after}"/>`,
    indent && `<w:ind w:left="${indent.left}" w:hanging="${indent.hanging}"/>`,
    align && `<w:jc w:val="${align}"/>`,
  ].filter(Boolean).join('')}</w:pPr>${content}</w:p>`
}

/** A coloured band across the top of the first page. */
function band(content: string, color: string, side: number) {
  return `<w:tbl><w:tblPr><w:tblpPr w:leftFromText="0" w:rightFromText="0" w:bottomFromText="120" w:vertAnchor="page" w:horzAnchor="page" w:tblpX="1" w:tblpY="1"/><w:tblW w:w="${PAGE_WIDTH}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="${side}" w:type="dxa"/><w:right w:w="${side}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${PAGE_WIDTH}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${PAGE_WIDTH}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${color}"/></w:tcPr>${content}</w:tc></w:tr></w:tbl>`
}

function header(template: CvTemplateId, data: CvData): string {
  const { name, major, faculty, email, phone, links } = data
  const { side, size } = looks[template]
  const everything = [email, phone, ...links].filter(Boolean).join(' | ')

  if (template === 'ieee') {
    const lines = [name, `${major}, ${UNIVERSITY}`, email, phone && `Phone ${phone}`, links.join(' | ')].filter(Boolean)
    return lines.map((line, i) =>
      paragraph(run(line, { bold: true }), { align: 'center', after: i === lines.length - 1 ? 360 : 0 })).join('')
  }
  if (template === 'harvard') {
    const contact = [email, phone, links.join(' | ')].filter(Boolean)
    return paragraph(run(name, { bold: true, size: 25 }), { align: 'center' }) +
      [faculty, UNIVERSITY, UNIVERSITY_CITY].map((line, i) =>
        paragraph(run(`${line}\t${contact[i] ?? ''}`), { tab: PAGE_WIDTH - side * 2 })).join('')
  }
  if (template === 'europass') {
    return band(
      paragraph(run(name, { bold: true, size: 38 }), { before: 560, after: 120 }) +
      paragraph(run(everything, { size: 19 }), { after: 420 }),
      'EEEFF1', side)
  }
  return band(
    paragraph(run(name, { size: 60, color: 'FFFFFF', font: 'Georgia' }), { before: 520, after: 80 }) +
    paragraph(run(major, { bold: true, color: 'F5D968' }), { after: 80 }) +
    paragraph(run(everything, { size, color: 'FFFFFF' }), { after: 420 }),
    '1B2A4A', side)
}

function block(template: CvTemplateId, item: CvBlock): string {
  const { side, size, muted } = looks[template]
  const rightEdge = PAGE_WIDTH - side * 2

  if (item.kind === 'heading') {
    return {
      ieee: () => paragraph(run(item.text, { bold: true, font: 'Arial' }), { heading: true, before: 220, after: 90, line: '000000' }),
      harvard: () => paragraph(run(item.text, { bold: true }), { heading: true, before: 240, after: 80, align: 'center' }),
      europass: () => paragraph(run(item.text, { bold: true, size: 18 }), { heading: true, before: 240, after: 110, line: '9A9A9A' }),
      modern: () => paragraph(run(item.text, { bold: true, size: 18, color: '8A1C3B', caps: true }), { heading: true, before: 230, after: 90 }),
    }[template]()
  }
  if (item.kind === 'label') return paragraph(run(item.text, { bold: true }), { keepWithNext: true, before: 100 })
  if (item.kind === 'text') return paragraph(run(item.text), { after: 60, bidi: rightToLeft.test(item.text.slice(0, 20)) })
  if (item.kind === 'row') {
    return paragraph(run(item.label, { bold: true }) + run(`\t${item.text}`), {
      after: 60, tab: 1540, indent: { left: 1540, hanging: 1540 },
    })
  }

  const { when, title, place, extra, byYear } = item
  if (template === 'ieee') {
    if (byYear) {
      const indent = { left: 970, hanging: 0 }
      return paragraph(run(`${when}\t${title}`, { bold: true }), {
        keepWithNext: true, tab: 970, indent: { left: 970, hanging: 840 },
      }) + paragraph(run(place), { indent, after: extra ? 0 : 120 }) + (extra && paragraph(run(extra), { indent, after: 120 }))
    }
    return paragraph(
      run(when && `${when}: `, { bold: true }) + run(title, { bold: true }) + run(place && ` – ${place}`),
      { after: extra ? 0 : 120, keepWithNext: Boolean(extra) },
    ) + (extra && paragraph(run(extra), { after: 120 }))
  }
  if (template === 'europass') {
    return paragraph(
      run(title, { bold: true, color: '111111' }) + run(place && `  |  ${place}`) + run(when && `  |  ${when}`, { size: 18 }),
      { after: extra ? 0 : 140, keepWithNext: Boolean(extra) },
    ) + (extra && paragraph(run(extra), { after: 140 }))
  }
  return paragraph(
    run(title, { bold: true }) + run(when && `\t${when}`, { size, color: muted }),
    { tab: rightEdge, keepWithNext: Boolean(place || extra), after: place || extra ? 0 : 130 },
  ) + (place && paragraph(run(place, { color: muted }), { after: extra ? 0 : 130, keepWithNext: Boolean(extra) })) +
    (extra && (template === 'harvard'
      ? paragraph(run(`•\t${extra}`), { after: 130, tab: 530, indent: { left: 530, hanging: 265 } })
      : paragraph(run(extra), { after: 130 })))
}

const main = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const officeRelations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships'
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

/** The files inside a Word document, by name. */
export function cvWordFiles(template: CvTemplateId, data: CvData): Record<string, string> {
  const { font, size, side, top, color } = looks[template]
  const { numbered } = cvTemplates[template]
  const body = header(template, data) + cvBlocks(template, data).map(item => block(template, item)).join('')
  const field = (name: string) => `<w:fldSimple w:instr=" ${name} ">${run('1', { size: 18, bold: template === 'ieee' })}</w:fldSimple>`
  const text = (value: string) => run(value, { size: 18, bold: template === 'ieee' })

  return {
    '[Content_Types].xml': `${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${wordType}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${wordType}.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="${wordType}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${declaration}<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${officeRelations}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${declaration}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(data.name)} CV</dc:title><dc:creator>${escapeXml(data.name)}</dc:creator></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${declaration}<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${officeRelations}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${officeRelations}/footer" Target="footer1.xml"/></Relationships>`,
    'word/styles.xml': `${declaration}<w:styles xmlns:w="${main}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/><w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`,
    'word/footer1.xml': `${declaration}<w:ftr xmlns:w="${main}">${paragraph(
      numbered ? text('Page ') + field('PAGE') + text(' of ') + field('NUMPAGES') : '',
      { align: template === 'europass' ? 'right' : 'center' },
    )}</w:ftr>`,
    'word/document.xml': `${declaration}<w:document xmlns:w="${main}" xmlns:r="${officeRelations}"><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="${PAGE_WIDTH}" w:h="${PAGE_HEIGHT}"/><w:pgMar w:top="${top}" w:right="${side}" w:bottom="1000" w:left="${side}" w:header="0" w:footer="480" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }
}

export async function cvWord(template: CvTemplateId, data: CvData): Promise<Blob> {
  const { strToU8, zipSync } = await import('fflate')
  const files = Object.fromEntries(Object.entries(cvWordFiles(template, data)).map(([name, xml]) => [name, strToU8(xml)]))
  return new Blob([zipSync(files) as BlobPart], { type: `${wordType}.document` })
}
