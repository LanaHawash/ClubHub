import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Download } from 'lucide-react'

import type { CvData } from '../../utils/cv/cvDocument'
import {
  cvBlocks, cvTemplateIds, cvTemplates, splitIntoPages, type CvBlock, type CvTemplateId,
} from '../../utils/cv/cvTemplates'
import { cx } from '../../utils/uiStyles'
import { Btn } from '../FigmaUI'
import CvBusy from './CvBusy'
import CvSheet, { FittedSheet } from './CvSheet'

const pageFonts = [
  '400 16px "EB Garamond"', '700 16px "EB Garamond"', '400 16px Carlito', '700 16px Carlito',
  '400 16px "Hanken Grotesk"', '600 16px "Hanken Grotesk"', '700 16px "Hanken Grotesk"', '400 16px "Instrument Serif"',
]

/** Waits for the fonts of the templates, but never for long: the pages work without them too. */
const fontsLoaded = () => Promise.race([
  Promise.allSettled(pageFonts.map(font => document.fonts.load(font))),
  new Promise(resolve => setTimeout(resolve, 6000)),
])

const PAGE_BOTTOM = 1050
const PAGE_TOP = 78

function measurePages(sheet: Element): number[][] {
  const { top } = sheet.getBoundingClientRect()
  const blocks = [...sheet.querySelectorAll('[data-block]')].map(element => {
    const box = element.getBoundingClientRect()
    return { top: box.top - top, bottom: box.bottom - top, keepWithNext: element.tagName === 'H3' }
  })
  return splitIntoPages(blocks, PAGE_BOTTOM, PAGE_TOP)
}

function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

type Pages = Record<CvTemplateId, CvBlock[][]>

export default function CvResult({ data, onEdit }: { data: CvData; onEdit: () => void }) {
  const [template, setTemplate] = useState<CvTemplateId>('ieee')
  const [pageIndex, setPageIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const [pages, setPages] = useState<Pages | null>(null)
  const [working, setWorking] = useState<'pdf' | 'word' | null>(null)
  const [result, setResult] = useState<{ done: boolean; text: string } | null>(null)
  const measured = useRef<HTMLDivElement>(null)
  const printed = useRef<HTMLDivElement>(null)

  // The data is built anew on every render of the page around it, but only its content matters.
  const key = JSON.stringify(data)
  const blocks = useMemo(() => {
    const content = JSON.parse(key) as CvData
    return cvTemplateIds.map(id => ({ id, list: cvBlocks(id, content) }))
  }, [key])

  useEffect(() => {
    let current = true
    void fontsLoaded().then(() => {
      if (!current || !measured.current) return
      const sheets = measured.current.children
      setPages(Object.fromEntries(blocks.map(({ id, list }, i) =>
        [id, measurePages(sheets[i].firstElementChild!).map(page => page.map(n => list[n]))])) as Pages)
    })
    return () => { current = false }
  }, [blocks])

  const shown = pages?.[template] ?? []
  const page = Math.min(pageIndex, Math.max(0, shown.length - 1))

  async function download(kind: 'pdf' | 'word') {
    setWorking(kind)
    setResult(null)
    const name = `${data.name} CV`
    try {
      if (kind === 'pdf') {
        const { cvPdf } = await import('../../utils/cv/cvPdf')
        saveFile(await cvPdf([...printed.current!.querySelectorAll<HTMLElement>('.cv-sheet')], name), `${name}.pdf`)
      } else {
        const { cvWord } = await import('../../utils/cv/cvWord')
        saveFile(await cvWord(template, data), `${name}.docx`)
      }
      setResult({ done: true, text: kind === 'pdf' ? 'Your PDF is downloaded.' : 'Your Word file is downloaded.' })
    } catch {
      setResult({ done: false, text: 'The file was not made. Please try again.' })
    } finally {
      setWorking(null)
    }
  }

  const round = 'grid size-11 place-items-center rounded-full bg-plum text-paper transition hover:bg-ink disabled:opacity-40'
  return (
    <>
      <div aria-hidden="true" inert className="invisible fixed left-0 top-0 -z-10 h-0 w-0 overflow-hidden">
        <div ref={measured} className="w-[794px]">
          {blocks.map(({ id, list }) => <div key={id}><CvSheet template={id} data={data} blocks={list} /></div>)}
        </div>
        <div ref={printed} className="w-[794px]">
          {shown.map((list, i) => <CvSheet key={i} template={template} data={data} blocks={list} page={{ number: i + 1, of: shown.length }} />)}
        </div>
      </div>

      {!pages ? <CvBusy /> : (
        <div className="mt-[26px] flex flex-wrap items-start gap-6 max-md:gap-3.5">
          <div className="min-w-0 max-w-full flex-[2.2_1_600px] max-[700px]:basis-full">
            <div tabIndex={0} role="document" aria-label="Your CV, one page at a time" className="overflow-x-auto rounded bg-white shadow-[0_24px_60px_-30px_#121a2e80]">
              <div className={zoomed ? 'w-[200%]' : 'w-full'}>
                <FittedSheet template={template} data={data} blocks={shown[page]} page={{ number: page + 1, of: shown.length }} />
              </div>
            </div>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-3">
              <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPageIndex(page - 1)} className={round}><ChevronLeft size={19} aria-hidden="true" /></button>
              <p aria-live="polite" className="min-w-24 text-center font-bold">Page {page + 1} of {shown.length}</p>
              <button type="button" aria-label="Next page" disabled={page === shown.length - 1} onClick={() => setPageIndex(page + 1)} className={round}><ChevronRight size={19} aria-hidden="true" /></button>
              <Btn v="ghost" className="min-h-11" onClick={() => setZoomed(current => !current)}>{zoomed ? 'Fit the page' : 'Zoom in'}</Btn>
            </div>
            <p className="mt-2.5 text-center text-sm text-ink-2">{cvTemplates[template].source}</p>
          </div>

          <aside className="grid min-w-0 max-w-full flex-[1_1_300px] grid-cols-[minmax(0,1fr)] gap-3.5">
            <div className="rounded-[28px] border border-ink/10 bg-card p-[22px]">
              <h2 className="mb-3.5 font-display text-[27px] leading-none">Template</h2>
              <div role="group" aria-label="Template" className="no-scrollbar grid grid-cols-2 gap-3.5 max-md:-mx-[22px] max-md:flex max-md:overflow-x-auto max-md:px-[22px] max-md:pb-2 max-md:pt-1">
                {cvTemplateIds.map(id => {
                  const selected = id === template
                  const count = pages[id].length
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => { setTemplate(id); setPageIndex(0); setResult(null) }}
                      className="min-w-0 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plum max-md:w-[104px] max-md:shrink-0"
                    >
                      <span aria-hidden="true" className={cx('block overflow-hidden rounded-md', selected ? 'ring-3 ring-plum' : 'ring-1 ring-ink/20')}>
                        <FittedSheet template={id} data={data} blocks={pages[id][0]} page={{ number: 1, of: count }} />
                      </span>
                      <span className={cx('mt-2 block text-[14.5px]', selected ? 'font-bold' : 'font-semibold')}>{cvTemplates[id].name}</span>
                      <span className="block text-[13px] text-ink-2">{count} {count === 1 ? 'page' : 'pages'}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            {template === 'harvard' && data.summary && (
              <p className="rounded-[28px] border border-ink/10 bg-card px-[18px] py-3.5 text-[14.5px]">Harvard's layout has no summary, so yours is left out here.</p>
            )}
            <div className="rounded-[28px] bg-butter p-[22px]">
              <h2 className="font-display text-[27px] leading-none">Download</h2>
              <div className="mt-3 grid gap-2">
                <Btn className="min-h-11 bg-plum" disabled={working !== null} onClick={() => void download('pdf')}>
                  <Download size={17} aria-hidden="true" /> {working === 'pdf' ? 'Making your PDF…' : 'PDF'}
                </Btn>
                <Btn v="ghost" className="min-h-11" disabled={working !== null} onClick={() => void download('word')}>
                  <Download size={17} aria-hidden="true" /> {working === 'word' ? 'Making your Word file…' : 'Word document'}
                </Btn>
              </div>
              {result && (result.done
                ? <p role="status" className="mt-3 flex items-center gap-2 font-bold"><Check size={18} aria-hidden="true" /> {result.text}</p>
                : <p role="alert" className="mt-3 rounded-[14px] bg-card px-3.5 py-2.5 font-semibold text-[#6e1630]">{result.text}</p>)}
            </div>
            <Btn v="ghost" className="min-h-11" onClick={onEdit}><ArrowLeft size={16} aria-hidden="true" /> Change what is in it</Btn>
          </aside>
        </div>
      )}
    </>
  )
}
