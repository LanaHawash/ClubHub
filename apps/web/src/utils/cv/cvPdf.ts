import type { Font } from 'fontkit'
import type { PDFFont, PDFPage } from 'pdf-lib'

import { buildTrueTypeFont, type LetterShape } from './trueTypeFont.ts'

type Glyph = LetterShape & { id: number; path: { commands: LetterShape['commands'] } }
/** Gives the font for a letter, when it has that letter. */
type Face = (code: number) => Promise<PDFFont | undefined>

const POINTS_PER_PIXEL = 595.28 / 794

/** Reads the parts of a Google Fonts style sheet: which file holds which letters. */
export function parseFontFaces(css: string): { url: string; ranges: [number, number][] }[] {
  return [...css.matchAll(/@font-face\s*{([^}]+)}/g)].flatMap(([, rule]) => {
    const url = /url\(([^)]+)\)/.exec(rule)?.[1]
    const ranges = [...rule.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)]
      .map(([, from, to]): [number, number] => [parseInt(from, 16), parseInt(to ?? from, 16)])
    return url ? [{ url: url.replace(/["']/g, ''), ranges }] : []
  })
}

async function read(url: string): Promise<Response> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('A font did not load.')
  return response
}

/** pdf-lib cannot cut letters out of a compressed web font, so this writes them out itself. */
function withPlainSubset(font: Font): Font {
  const createSubset = () => {
    const letters = [font.getGlyph(0) as unknown as Glyph]
    const places = new Map([[0, 0]])
    return {
      includeGlyph(letter: Glyph | number) {
        const glyph = typeof letter === 'number' ? font.getGlyph(letter) as unknown as Glyph : letter
        if (!places.has(glyph.id)) places.set(glyph.id, letters.push(glyph) - 1)
        return places.get(glyph.id)
      },
      encodeStream() {
        const listeners: Record<string, (bytes?: Uint8Array) => void> = {}
        const stream = {
          on(event: string, listener: (bytes?: Uint8Array) => void) {
            listeners[event] = listener
            if (event === 'end') {
              queueMicrotask(() => {
                listeners.data(buildTrueTypeFont(
                  letters.map(({ path, advanceWidth }) => ({ commands: path.commands, advanceWidth })), font,
                ))
                listeners.end()
              })
            }
            return stream
          },
        }
        return stream
      },
    }
  }
  return Object.assign(font, { createSubset })
}

const toNumbers = (color: string) => (color.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number)

/** Draws the pages on the screen into a PDF, with real text that can be selected and searched. */
export async function cvPdf(sheets: HTMLElement[], title: string): Promise<Blob> {
  const [{ PDFDocument, StandardFonts, rgb, setCharacterSpacing }, fontkit] =
    await Promise.all([import('pdf-lib'), import('fontkit')])
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  const fill = (color: string) => {
    const [r, g, b] = toNumbers(color)
    return rgb(r / 255, g / 255, b / 255)
  }

  const families = new Map<string, Promise<Face[]>>()
  function facesFor({ fontFamily, fontWeight }: CSSStyleDeclaration): Promise<Face[]> {
    const family = fontFamily.split(',')[0].replace(/["']/g, '').trim()
    const key = `${family}:${fontWeight}`
    let faces = families.get(key)
    if (!faces) {
      faces = family === 'Arial' ? arial(Number(fontWeight) >= 600) : webFont(family, Number(fontWeight))
      families.set(key, faces)
    }
    return faces
  }

  // Every PDF reader has Helvetica, and its letters are as wide as those of Arial.
  async function arial(bold: boolean): Promise<Face[]> {
    const font = await pdf.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica)
    const letters = new Set(font.getCharacterSet())
    return [async code => letters.has(code) ? font : undefined]
  }

  async function webFont(family: string, weight: number): Promise<Face[]> {
    const css = await (await read(
      `https://fonts.googleapis.com/css2?family=${family.replaceAll(' ', '+')}:wght@${weight}`)).text()
    return parseFontFaces(css).map(({ url, ranges }) => {
      let loaded: Promise<{ face: Font; font: PDFFont }> | undefined
      const load = async () => {
        const bytes = new Uint8Array(await (await read(url)).arrayBuffer())
        let face = fontkit.create(bytes as never) as Font
        if (face.variationAxes?.wght) face = face.getVariation({ wght: weight })
        pdf.registerFontkit({ create: () => withPlainSubset(face) } as never)
        return { face, font: await pdf.embedFont(bytes, { subset: true }) }
      }
      return async code => {
        if (!ranges.some(([from, to]) => code >= from && code <= to)) return undefined
        // A file can miss a letter that its range promises.
        const { face, font } = await (loaded ??= load())
        return face.hasGlyphForCodePoint(code) ? font : undefined
      }
    })
  }

  async function drawAsPicture(page: PDFPage, text: string, style: CSSStyleDeclaration, box: DOMRect, x: number, baseline: number) {
    const sharpness = 4
    const room = 6
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil((box.width + room * 2) * sharpness)
    canvas.height = Math.ceil((box.height + room * 2) * sharpness)
    const pen = canvas.getContext('2d')!
    pen.scale(sharpness, sharpness)
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    pen.fillStyle = style.color
    pen.textAlign = 'left'
    const ascent = pen.measureText(text).fontBoundingBoxAscent
    pen.fillText(text, room, room + ascent)
    const width = canvas.width / sharpness
    const height = canvas.height / sharpness
    page.drawImage(await pdf.embedPng(canvas.toDataURL('image/png')), {
      x: (x - room) * POINTS_PER_PIXEL,
      y: page.getHeight() - (baseline - ascent - room + height) * POINTS_PER_PIXEL,
      width: width * POINTS_PER_PIXEL,
      height: height * POINTS_PER_PIXEL,
    })
  }

  const ruler = document.createElement('canvas').getContext('2d')!

  async function drawText(page: PDFPage, node: Text, origin: DOMRect) {
    const style = getComputedStyle(node.parentElement!)
    const faces = await facesFor(style)
    const size = parseFloat(style.fontSize)
    ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const { fontBoundingBoxAscent: ascent } = ruler.measureText('H')
    const range = document.createRange()
    const boxOf = (from: number, to: number) => {
      range.setStart(node, from)
      range.setEnd(node, to)
      return range.getBoundingClientRect()
    }

    for (const word of node.data.matchAll(/[^\s\u00a0]+/g)) {
      // One piece per line and per font file. Nearly every word is one piece.
      const pieces: { from: number; to: number; top: number; font?: PDFFont }[] = []
      let at = word.index
      for (const letter of word[0]) {
        const code = letter.codePointAt(0)!
        const { top } = boxOf(at, at + letter.length)
        let font: PDFFont | undefined
        for (const face of faces) if ((font = await face(code))) break
        const last = pieces.at(-1)
        if (last && last.font === font && Math.abs(last.top - top) < size / 2) last.to += letter.length
        else pieces.push({ from: at, to: at + letter.length, top, font })
        at += letter.length
      }

      for (const { from, to, font } of pieces) {
        const box = boxOf(from, to)
        const x = box.left - origin.left
        const baseline = box.top - origin.top + ascent
        const written = node.data.slice(from, to)
        const text = style.textTransform === 'uppercase' ? written.toUpperCase() : written
        if (!font) {
          await drawAsPicture(page, text, style, box, x, baseline)
          continue
        }
        const points = size * POINTS_PER_PIXEL
        // Spreads the letters exactly as far as they are on the screen.
        const spacing = (box.width * POINTS_PER_PIXEL - font.widthOfTextAtSize(text, points)) / [...text].length
        page.pushOperators(setCharacterSpacing(spacing))
        const endsWord = to === word.index + word[0].length
        page.drawText(endsWord ? `${text} ` : text, {
          x: x * POINTS_PER_PIXEL,
          y: page.getHeight() - baseline * POINTS_PER_PIXEL,
          size: points,
          font,
          color: fill(style.color),
        })
      }
    }
  }

  for (const sheet of sheets) {
    const page = pdf.addPage([595.28, 841.89])
    const origin = sheet.getBoundingClientRect()
    const drawBox = (left: number, top: number, width: number, height: number, color: string) =>
      page.drawRectangle({
        x: (left - origin.left) * POINTS_PER_PIXEL,
        y: page.getHeight() - (top - origin.top + height) * POINTS_PER_PIXEL,
        width: width * POINTS_PER_PIXEL,
        height: height * POINTS_PER_PIXEL,
        color: fill(color),
      })

    for (const element of sheet.querySelectorAll('*')) {
      const { backgroundColor, borderBottomWidth, borderBottomColor } = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      const line = parseFloat(borderBottomWidth)
      if (toNumbers(backgroundColor)[3] !== 0) drawBox(box.left, box.top, box.width, box.height, backgroundColor)
      if (line > 0) drawBox(box.left, box.bottom - line, box.width, line, borderBottomColor)
    }
    const texts = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) await drawText(page, texts.currentNode as Text, origin)
  }

  return new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })
}
