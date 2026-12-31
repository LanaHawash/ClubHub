/** One drawn letter: its outline in font units, and how far the pen moves after it. */
export type LetterShape = {
  commands: { command: string; args: number[] }[]
  advanceWidth: number
}

type Point = { x: number; y: number; onCurve: boolean }

type FontMeasures = {
  unitsPerEm: number
  ascent: number
  descent: number
}

function toContours(shape: LetterShape): Point[][] {
  const contours: Point[][] = []
  let points: Point[] = []
  const finish = () => {
    // Closing the outline already draws the line back to the first point.
    const [first] = points
    const last = points.at(-1)
    if (points.length > 1 && last?.onCurve && last.x === first.x && last.y === first.y) points.pop()
    if (points.length > 1) contours.push(points)
    points = []
  }

  for (const { command, args } of shape.commands) {
    const n = args.map(Math.round)
    if (command === 'moveTo') {
      finish()
      points.push({ x: n[0], y: n[1], onCurve: true })
    } else if (command === 'lineTo') {
      points.push({ x: n[0], y: n[1], onCurve: true })
    } else if (command === 'quadraticCurveTo') {
      points.push({ x: n[0], y: n[1], onCurve: false }, { x: n[2], y: n[3], onCurve: true })
    } else if (command === 'bezierCurveTo') {
      throw new Error('This font has outlines that cannot be embedded.')
    }
  }
  finish()
  return contours
}

function encodeLetter(shape: LetterShape): { bytes: number[]; box: number[]; points: number; contours: number } {
  const contours = toContours(shape)
  const all = contours.flat()
  if (all.length === 0) return { bytes: [], box: [0, 0, 0, 0], points: 0, contours: 0 }

  const xs = all.map(point => point.x)
  const ys = all.map(point => point.y)
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  const bytes: number[] = []
  const short = (value: number) => bytes.push((value >> 8) & 255, value & 255)

  short(contours.length)
  box.forEach(short)
  let end = -1
  for (const contour of contours) short(end += contour.length)
  short(0)
  for (const point of all) bytes.push(point.onCurve ? 1 : 0)
  for (const values of [xs, ys]) {
    let previous = 0
    for (const value of values) {
      short(value - previous)
      previous = value
    }
  }
  while (bytes.length % 4) bytes.push(0)
  return { bytes, box, points: all.length, contours: contours.length }
}

const words = (...values: number[]) => values.flatMap(value => [(value >> 8) & 255, value & 255])
const long = (value: number) => words(value >>> 16, value & 0xffff)

function checksum(bytes: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) {
    sum = (sum + (((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0)) >>> 0
  }
  return sum
}

/**
 * Writes a small TrueType font that holds only the given letters, in order.
 * The web fonts arrive compressed, and a PDF needs plain outlines.
 */
export function buildTrueTypeFont(shapes: LetterShape[], measures: FontMeasures): Uint8Array {
  const letters = shapes.map(encodeLetter)
  const offsets = [0]
  for (const letter of letters) offsets.push(offsets.at(-1)! + letter.bytes.length)
  const box = [0, 1, 2, 3].map(i =>
    letters.reduce((edge, letter) => (i < 2 ? Math.min : Math.max)(edge, letter.box[i]), 0))
  const widest = Math.max(0, ...shapes.map(shape => Math.round(shape.advanceWidth)))
  const ascent = Math.round(measures.ascent)
  const descent = Math.round(measures.descent)

  const tables: [string, number[]][] = [
    ['glyf', letters.flatMap(letter => letter.bytes)],
    ['head', [
      ...long(0x00010000), ...long(0x00010000), ...long(0), ...long(0x5f0f3cf5),
      ...words(0, measures.unitsPerEm), ...long(0), ...long(0), ...long(0), ...long(0),
      ...words(...box, 0, 8, 2, 1, 0),
    ]],
    ['hhea', [
      ...long(0x00010000),
      ...words(ascent, descent, 0, widest, 0, 0, box[2], 1, 0, 0, 0, 0, 0, 0, 0, letters.length),
    ]],
    ['hmtx', letters.flatMap((letter, i) => words(Math.round(shapes[i].advanceWidth), letter.box[0]))],
    ['loca', offsets.flatMap(long)],
    ['maxp', [
      ...long(0x00010000),
      ...words(
        letters.length,
        Math.max(...letters.map(letter => letter.points)),
        Math.max(...letters.map(letter => letter.contours)),
        0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
      ),
    ]],
  ]

  const power = Math.floor(Math.log2(tables.length))
  const header = [
    ...long(0x00010000),
    ...words(tables.length, 16 * 2 ** power, power, tables.length * 16 - 16 * 2 ** power),
  ]
  let position = header.length + tables.length * 16
  const body: Uint8Array[] = []
  for (const [tag, data] of tables) {
    const bytes = new Uint8Array(Math.ceil(data.length / 4) * 4)
    bytes.set(data)
    header.push(
      ...[...tag].map(letter => letter.charCodeAt(0)),
      ...long(checksum(bytes)), ...long(position), ...long(data.length),
    )
    body.push(bytes)
    position += bytes.length
  }

  const font = new Uint8Array(position)
  font.set(header)
  let at = header.length
  for (const bytes of body) {
    font.set(bytes, at)
    at += bytes.length
  }
  // The head table keeps a number that makes the whole file add up to a fixed sum.
  const head = header.length + body[0].length
  font.set(long((0xb1b0afba - checksum(font)) >>> 0), head + 8)
  return font
}
