import { inflateSync } from 'node:zlib';
import type { CertificatePdfService } from '../../src/modules/events/certificate-pdf.service';
import { readFileSync } from 'node:fs';

import {
  resolve as resolvePath,
} from 'node:path';

import {
  create as createFont,
  type Font,
} from 'fontkit';

export const unavailable = {
  code: 'CERTIFICATE_RENDERING_UNAVAILABLE',
  message: 'The certificate document is currently unavailable.',
};

// Fault injection is local to the service instance. Never overwrite actual assets.
export function breakFont(service: CertificatePdfService, mode: 'missing' | 'corrupt') {
  const loader = service as unknown as {
    loadFonts(): Record<'serif' | 'italic' | 'sans' | 'arabic', Buffer>;
  };
  const fonts = loader.loadFonts();
  return jest.spyOn(loader, 'loadFonts').mockImplementation(() => {
    if (mode === 'missing') throw new Error('ENOENT private font path');
    return { ...fonts, arabic: Buffer.from('invalid TTF') };
  });
}

interface InspectedCertificateLine {
  text: string;
  x: number;
  y: number;
}

interface InspectedCertificateRun
  extends InspectedCertificateLine {
  logical: string;
}

function openCertificateFont(
  bytes: Buffer,
): Font {
  const result = createFont(bytes);

  if (!result || !('getGlyph' in result)) {
    throw new Error(
      'Expected a single TrueType font',
    );
  }

  return result;
}

function decodeCertificateUtf16(
  hex: string,
): string {
  const clean = hex.replace(/\s+/g, '');

  if (
    clean.length % 4 !== 0 ||
    !/^[0-9a-f]*$/i.test(clean)
  ) {
    throw new Error(
      'Invalid UTF-16BE PDF text',
    );
  }

  return Buffer.from(clean, 'hex')
    .swap16()
    .toString('utf16le');
}

function decodeCertificateLiteral(
  literal: string,
): string {
  const bytes: number[] = [];

  const escapes: Record<string, number> = {
    n: 10,
    r: 13,
    t: 9,
    b: 8,
    f: 12,
    '(': 40,
    ')': 41,
    '\\': 92,
  };

  for (
    let index = 0;
    index < literal.length;
    index++
  ) {
    const character = literal[index];

    if (character !== '\\') {
      bytes.push(literal.charCodeAt(index));
      continue;
    }

    index++;

    if (index >= literal.length) {
      throw new Error(
        'Incomplete PDF literal escape',
      );
    }

    const next = literal[index];

    if (next === '\r' || next === '\n') {
      if (
        next === '\r' &&
        literal[index + 1] === '\n'
      ) {
        index++;
      }

      continue;
    }

    if (/[0-7]/.test(next)) {
      let octal = next;

      while (
        octal.length < 3 &&
        /[0-7]/.test(
          literal[index + 1] ?? '',
        )
      ) {
        octal += literal[++index];
      }

      bytes.push(parseInt(octal, 8) & 255);
      continue;
    }

    bytes.push(
      escapes[next] ??
        literal.charCodeAt(index),
    );
  }

  const buffer = Buffer.from(bytes);

  if (
    buffer.length >= 2 &&
    buffer[0] === 0xfe &&
    buffer[1] === 0xff
  ) {
    if (buffer.length % 2 !== 0) {
      throw new Error(
        'Odd UTF-16 ActualText length',
      );
    }

    return buffer
      .subarray(2)
      .swap16()
      .toString('utf16le');
  }

  return buffer.toString('latin1');
}

function readCertificateCMap(
  source: string,
): Map<number, string> {
  const result = new Map<number, string>();

  const ranges =
    /<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*\[([^\]]*)\]/gi;

  for (const match of source.matchAll(ranges)) {
    const first = parseInt(match[1], 16);
    const last = parseInt(match[2], 16);

    const entries = [
      ...match[3].matchAll(
        /<([0-9a-f\s]*)>/gi,
      ),
    ];

    if (
      last < first ||
      entries.length !== last - first + 1
    ) {
      throw new Error(
        'Malformed PDFKit ToUnicode range',
      );
    }

    entries.forEach((entry, index) => {
      result.set(
        first + index,

        decodeCertificateUtf16(entry[1]),
      );
    });
  }

  for (const block of source.matchAll(
    /beginbfchar([\s\S]*?)endbfchar/g,
  )) {
    for (const entry of block[1].matchAll(
      /<([0-9a-f]+)>\s*<([0-9a-f\s]*)>/gi,
    )) {
      result.set(
        parseInt(entry[1], 16),

        decodeCertificateUtf16(entry[2]),
      );
    }
  }

  if (result.size === 0) {
    throw new Error(
      'Unsupported or empty PDFKit ToUnicode CMap',
    );
  }

  return result;
}

function inspectArabicCertificateGlyphs(
  actualText: string,
  cids: number[],
  table: Map<number, string>,
  embedded: Font,
  original: Font,
  resource: string,
): string {
  const shaped = original.layout(
    actualText,
    [],
  );

  if (shaped.direction !== 'rtl') {
    throw new Error(
      'Arabic shaping did not resolve RTL',
    );
  }

  if (shaped.glyphs.length !== cids.length) {
    throw new Error(
      `Arabic glyph count mismatch in ${resource}: ` +
      `expected ${shaped.glyphs.length}, ` +
      `received ${cids.length}`,
    );
  }

  const painted: string[] = [];

  for (let index = 0; index < cids.length; index++) {
    const cid = cids[index];

    const identifier =
      resource +
      ' CID ' +
      cid.toString(16).padStart(4, '0');

    if (
      cid === 0 ||
      cid >= embedded.numGlyphs ||
      !table.has(cid)
    ) {
      throw new Error(
        'Missing or unmapped glyph in ' +
        identifier,
      );
    }

    const mapped = table.get(cid)!;

    if (/[\0\ufffd]/u.test(mapped)) {
      throw new Error(
        'Invalid Unicode mapping in ' +
        identifier,
      );
    }

    const expected = shaped.glyphs[index];
    const received = embedded.getGlyph(cid);

    if (
      !expected ||
      !received ||
      expected.id === 0 ||
      received.id === 0
    ) {
      throw new Error(
        'Missing Arabic glyph in ' +
        identifier,
      );
    }

    if (
      original.unitsPerEm !==
      embedded.unitsPerEm
    ) {
      throw new Error(
        'Arabic font units mismatch in ' +
        identifier,
      );
    }

    const expectedPath =
      expected.path.toSVG();

    const receivedPath =
      received.path.toSVG();

    if (expectedPath !== receivedPath) {
      throw new Error(
        'Arabic glyph outline mismatch in ' +
        identifier,
      );
    }

    if (
      Math.abs(
        expected.advanceWidth -
        received.advanceWidth,
      ) > 0.01
    ) {
      throw new Error(
        'Arabic glyph advance mismatch in ' +
        identifier,
      );
    }

    const codePoints = expected.codePoints;

    if (codePoints.length === 0) {
      const position =
        shaped.positions[index];

      if (
        !expectedPath ||
        !receivedPath ||
        !position ||
        Math.abs(position.xAdvance) > 0.01
      ) {
        throw new Error(
          'Unverified Arabic glyph component in ' +
          identifier,
        );
      }

      // A contextual component contributes ink.
      // Its parent supplies the logical character.
      continue;
    }

    const characters =
      String.fromCodePoint(...codePoints);

    if (mapped.length === 0) {
      throw new Error(
        'Missing primary glyph mapping in ' +
        identifier,
      );
    }

    if (
      !expectedPath &&
      !/^[\s\u200c\u200d]+$/u.test(characters)
    ) {
      throw new Error(
        'Arabic primary glyph has no ink in ' +
        identifier,
      );
    }

    painted.push(characters);
  }

  const paintText = painted.join('');

  if (!paintText) {
    throw new Error(
      'Arabic run produced no paint-order text',
    );
  }

  return paintText;
}

// Narrow reader for PDFKit 0.21's single-page, embedded Identity-H output.
// Decode actual TJ glyphs via ToUnicode. Fail closed on unexpected stream formats.
// Text is in paint order, not logical Unicode order. It cannot prove ink shaping.
export function inspectPdf(bytes: Buffer) {
  expect(Buffer.isBuffer(bytes)).toBe(true);

  const raw = bytes.toString('latin1');

  expect(raw).toMatch(/^%PDF-1\.\d/);

  const end =
    /startxref\s+(\d+)\s+%%EOF\s*$/.exec(raw);

  expect(end).not.toBeNull();

  expect(
    raw.slice(
      Number(end![1]),
      Number(end![1]) + 4,
    ),
  ).toBe('xref');

  const objects = new Map<number, string>();

  for (const match of raw.matchAll(
    /^(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/gm,
  )) {
    objects.set(
      Number(match[1]),
      match[2],
    );
  }

  function resolve(
    source: string,
    key: string,
  ) {
    const ref = new RegExp(
      '/' + key + '\\s+(\\d+) 0 R',
    ).exec(source);

    const value =
      ref && objects.get(Number(ref[1]));

    if (!value) {
      throw new Error(
        'Missing PDF reference /' + key,
      );
    }

    return value;
  }

  function stream(obj: string) {
    const data =
      /\nstream\r?\n([\s\S]*)\r?\nendstream/
        .exec(obj);

    if (!data) {
      throw new Error(
        'Expected PDF stream',
      );
    }

    return obj.includes('/FlateDecode')
      ? inflateSync(
          Buffer.from(data[1], 'latin1'),
        ).toString('latin1')
      : data[1];
  }

  const pages = [...objects.values()]
    .filter(obj =>
      /\/Type\s+\/Page\b/.test(obj),
    );

  expect(pages).toHaveLength(1);

  const page = pages[0];

  const resources =
    resolve(page, 'Resources');

  const content =
    stream(resolve(page, 'Contents'));

  const box =
    /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/
      .exec(page);

  if (!box) {
    throw new Error(
      'Missing page bounds',
    );
  }

  const maps =
    new Map<string, Map<number, string>>();

  const embeddedFonts =
    new Map<string, Font>();

  let originalArabic: Font | undefined;

  function getOriginalArabic(): Font {
    if (!originalArabic) {
      originalArabic = openCertificateFont(
        readFileSync(
          resolvePath(
            __dirname,
            '../../assets/certificates/v1/fonts',
            'NotoNaskhArabic.ttf',
          ),
        ),
      );
    }

    return originalArabic;
  }

  function getCMap(
    key: string,
  ): Map<number, string> {
    let table = maps.get(key);

    if (!table) {
      const font = resolve(resources, key);

      const cmap = stream(
        resolve(font, 'ToUnicode'),
      );

      table = readCertificateCMap(cmap);

      maps.set(key, table);
    }

    return table;
  }

  function getEmbeddedFont(
    key: string,
  ): Font {
    const cached = embeddedFonts.get(key);

    if (cached) {
      return cached;
    }

    const font = resolve(resources, key);

    if (!/\/Encoding\s*\/Identity-H\b/.test(font)) {
      throw new Error(
        'Expected Identity-H Arabic font',
      );
    }

    const descendantReference =
      /\/DescendantFonts\s*\[\s*(\d+)\s+0\s+R\s*\]/
        .exec(font);

    if (!descendantReference) {
      throw new Error(
        'Missing Arabic descendant font',
      );
    }

    const descendant = objects.get(
      Number(descendantReference[1]),
    );

    if (!descendant) {
      throw new Error(
        'Unresolved Arabic descendant font',
      );
    }

    if (
      /\/CIDToGIDMap\b/.test(descendant) &&
      !/\/CIDToGIDMap\s*\/Identity\b/.test(
        descendant,
      )
    ) {
      throw new Error(
        'Unsupported Arabic CID-to-GID mapping',
      );
    }

    const descriptor = resolve(
      descendant,
      'FontDescriptor',
    );

    const fontBytes = Buffer.from(
      stream(
        resolve(descriptor, 'FontFile2'),
      ),
      'latin1',
    );

    const result =
      openCertificateFont(fontBytes);

    embeddedFonts.set(key, result);

    return result;
  }

  const lines: InspectedCertificateLine[] = [];
  const logicalLines: string[] = [];

  let activeLine:
    | InspectedCertificateRun[]
    | undefined;

  let actualText: string | undefined;
  let actualBlocks = 0;

  const operators =
    /\/ClubHubLine\s+BMC\b|\/Span\s*<<\s*\/ActualText\s*(?:\(((?:\\[\s\S]|[^\\()])*)\)|<([0-9a-f\s]+)>)\s*>>\s*BDC\b|\bBT\b([\s\S]*?)\bET\b|\bEMC\b/gi;

  for (const operation of content.matchAll(
    operators,
  )) {
    const token = operation[0];

    if (token.startsWith('/ClubHubLine')) {
      if (activeLine || actualText !== undefined) {
        throw new Error(
          'Unexpected nested certificate line',
        );
      }

      activeLine = [];
      continue;
    }

    if (token.startsWith('/Span')) {
      if (actualText !== undefined) {
        throw new Error(
          'Unexpected nested ActualText',
        );
      }

      actualText =
        operation[1] !== undefined
          ? decodeCertificateLiteral(
              operation[1],
            )
          : decodeCertificateUtf16(
              operation[2],
            ).replace(/^\ufeff/u, '');

      if (
        !actualText ||
        /[\0\ufffd]/u.test(actualText)
      ) {
        throw new Error(
          'Invalid certificate ActualText',
        );
      }

      actualBlocks = 0;
      continue;
    }

    if (token === 'EMC') {
      if (actualText !== undefined) {
        if (actualBlocks !== 1) {
          throw new Error(
            'ActualText must cover exactly one text block',
          );
        }

        actualText = undefined;
        actualBlocks = 0;
        continue;
      }

      if (!activeLine) {
        throw new Error(
          'Unexpected certificate EMC',
        );
      }

      if (activeLine.length > 0) {
        const visual = [...activeLine].sort(
          (left, right) => left.x - right.x,
        );

        const baseline = visual[0].y;

        for (const run of visual) {
          if (
            Math.abs(run.y - baseline) > 0.1
          ) {
            throw new Error(
              'Certificate run baseline mismatch',
            );
          }
        }

        lines.push({
          text: visual
            .map(run => run.text)
            .join(''),

          x: visual[0].x,

          y: baseline,
        });

        logicalLines.push(
          activeLine
            .map(run => run.logical)
            .join(''),
        );
      }

      activeLine = undefined;
      continue;
    }

    const block = operation[3];

    if (block === undefined) {
      throw new Error(
        'Unsupported certificate text operator',
      );
    }

    const font =
      /\/(F\d+)\s+([\d.]+)\s+Tf/.exec(block);

    const position =
      /1 0 0 1 ([-\d.]+) ([-\d.]+) Tm/
        .exec(block);

    if (!font || !position) {
      throw new Error(
        'Missing PDF text position or font',
      );
    }

    const key = font[1];
    const table = getCMap(key);

    const cids: number[] = [];

    for (const entry of block.matchAll(
      /<([0-9a-f]+)>/gi,
    )) {
      const hex = entry[1];

      if (hex.length % 4 !== 0) {
        throw new Error(
          'Truncated Identity-H glyph sequence',
        );
      }

      for (
        let offset = 0;
        offset < hex.length;
        offset += 4
      ) {
        cids.push(
          parseInt(
            hex.slice(offset, offset + 4),
            16,
          ),
        );
      }
    }

    if (cids.length === 0) {
      throw new Error(
        'Empty PDFKit text block',
      );
    }

    let painted: string;

    if (
      actualText !== undefined &&
      /\p{Script=Arabic}/u.test(actualText) &&
      /\p{L}/u.test(actualText)
    ) {
      painted =
        inspectArabicCertificateGlyphs(
          actualText,

          cids,

          table,

          getEmbeddedFont(key),

          getOriginalArabic(),

          key,
        );
    } else {
      painted = cids.map(cid => {
        const value = table.get(cid);

        if (
          cid === 0 ||
          !value ||
          /[\0\ufffd]/u.test(value)
        ) {
          throw new Error(
            'Missing or unmapped glyph in ' +
            key +
            ' CID ' +
            cid.toString(16).padStart(4, '0'),
          );
        }

        return value;
      }).join('');
    }

    if (actualText !== undefined) {
      actualBlocks++;
    }

    const run: InspectedCertificateRun = {
      text: painted,

      logical: actualText ?? painted,

      x: Number(position[1]),

      y: Number(position[2]),
    };

    if (
      !Number.isFinite(run.x) ||
      !Number.isFinite(run.y)
    ) {
      throw new Error(
        'Invalid PDFKit text coordinates',
      );
    }

    if (activeLine) {
      activeLine.push(run);
    } else {
      lines.push({
        text: run.text,

        x: run.x,

        y: run.y,
      });

      logicalLines.push(run.logical);
    }
  }

  if (
    activeLine !== undefined ||
    actualText !== undefined
  ) {
    throw new Error(
      'Unclosed certificate marked content',
    );
  }

  expect(lines.length).toBeGreaterThan(0);

  return {
    lines,

    width: Number(box[1]),

    height: Number(box[2]),

    text: lines
      .map(line => line.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),

    logicalText: logicalLines
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
  };
}
