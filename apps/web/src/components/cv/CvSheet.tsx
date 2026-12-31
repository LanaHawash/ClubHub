import { useLayoutEffect, useRef, useState } from 'react'

import { UNIVERSITY, UNIVERSITY_CITY, type CvData } from '../../utils/cv/cvDocument'
import { cvTemplates, type CvBlock, type CvTemplateId } from '../../utils/cv/cvTemplates'
import { cx } from '../../utils/uiStyles'
import './cv.css'

function Header({ template, data }: { template: CvTemplateId; data: CvData }) {
  const { name, major, faculty, email, phone, links } = data
  const everything = [email, phone, ...links].filter(Boolean).join(' | ')

  if (template === 'ieee') {
    return (
      <header>
        <p>{name}</p>
        <p>{major}, {UNIVERSITY}</p>
        {email && <p>{email}</p>}
        {phone && <p>Phone {phone}</p>}
        {links.length > 0 && <p>{links.join(' | ')}</p>}
      </header>
    )
  }
  if (template === 'harvard') {
    return (
      <header>
        <p className="cv-name">{name}</p>
        <div className="cv-contact">
          <div><p>{faculty}</p><p>{UNIVERSITY}</p><p>{UNIVERSITY_CITY}</p></div>
          <div>{[email, phone, links.join(' | ')].filter(Boolean).map(line => <p key={line}>{line}</p>)}</div>
        </div>
      </header>
    )
  }
  return (
    <header>
      <p className="cv-name">{name}</p>
      {template === 'modern' && <p className="cv-major">{major}</p>}
      {everything && <p>{everything}</p>}
    </header>
  )
}

function Block({ template, block }: { template: CvTemplateId; block: CvBlock }) {
  if (block.kind === 'heading') {
    return <h3 data-block="" className="cv-h">{block.text}{template === 'europass' && <i className="cv-rule" />}</h3>
  }
  if (block.kind === 'label') return <h3 data-block="" className="cv-label">{block.text}</h3>
  if (block.kind === 'text') return <p data-block="" dir="auto" className="cv-p">{block.text}</p>
  if (block.kind === 'row') {
    return <p data-block="" className="cv-row"><strong>{block.label}</strong><span>{block.text}</span></p>
  }

  const { when, title, place, extra, byYear } = block
  if (template === 'ieee') {
    return (
      <div data-block="" className={cx('cv-item', byYear && 'cv-year')}>
        {when && <strong className="cv-when">{byYear ? when : `${when}: `}</strong>}
        <strong>{title}</strong>
        {place && <span>{byYear ? place : ` – ${place}`}</span>}
        {extra && <span className="cv-extra">{extra}</span>}
      </div>
    )
  }
  if (template === 'europass') {
    return (
      <div data-block="" className="cv-item">
        <strong className="cv-title">{title}</strong>
        {place && <span>|{'\u00a0'} {place}</span>}
        {when && <span className="cv-when">|{'\u00a0'} {when}</span>}
        {extra && <span className="cv-extra">{extra}</span>}
      </div>
    )
  }
  return (
    <div data-block="" className="cv-item">
      <strong>{title}</strong>
      <span className="cv-when">{when}</span>
      {place && <span className="cv-place">{place}</span>}
      {extra && (
        <span className="cv-extra">
          {template === 'harvard' && <span className="cv-bullet">•</span>}
          {extra}
        </span>
      )}
    </div>
  )
}

/** One A4 page. Without a page number it is one long sheet, used for measuring. */
export default function CvSheet({ template, data, blocks, page }: {
  template: CvTemplateId
  data: CvData
  blocks: CvBlock[]
  page?: { number: number; of: number }
}) {
  return (
    <div className={cx('cv-sheet', `cv-${template}`, !page && 'cv-tall')}>
      <div className="cv-body">
        {(!page || page.number === 1) && <Header template={template} data={data} />}
        {blocks.map((block, i) => <Block key={i} template={template} block={block} />)}
      </div>
      {page && cvTemplates[template].numbered && <p className="cv-foot">Page {page.number} of {page.of}</p>}
    </div>
  )
}

/** The same page, as wide as the space it is given. */
export function FittedSheet(props: Parameters<typeof CvSheet>[0]) {
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useLayoutEffect(() => {
    const element = frame.current!
    const fit = () => setScale(element.clientWidth / 794)
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={frame} className="relative aspect-[794/1123] w-full overflow-hidden bg-white">
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
        <CvSheet {...props} />
      </div>
    </div>
  )
}
