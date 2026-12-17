import {
  getDocument,
} from 'pdfjs-dist/legacy/build/pdf.mjs';

import {
  PDFArray,
  PDFDocument as InspectionPdfDocument,
  PDFRawStream,
  PDFHexString,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';

import type {
  CertificateChromiumRendererService,
} from '../../src/modules/events/certificate-chromium-renderer.service';

interface ChromiumInspectionLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  direction: string;
}

interface ChromiumSemanticPart {
  text: string;
  geometry: ChromiumInspectionLine[];
  eol: boolean;
}

interface ChromiumInspectionFrame {
  tag: string;
  actual?: string;
  parts: ChromiumSemanticPart[];
}

function decodeChromiumActualText(
  value: string,
  encoding: 'hex' | 'literal',
): string {
  const decoded =
    encoding === 'hex'
      ? PDFHexString.of(
          value.replace(/\s+/g, ''),
        ).decodeText()
      : PDFString.of(value).decodeText();

  if (
    !decoded ||
    /[\0\ufffd]/u.test(decoded)
  ) {
    throw new Error(
      'Invalid Chromium ActualText',
    );
  }

  return decoded;
}

async function readChromiumSpanSemantics(
  bytes: Buffer,
): Promise<Array<string | undefined>> {
  const pdf = await InspectionPdfDocument.load(
    bytes,
    {
      updateMetadata: false,
    },
  );

  if (pdf.getPageCount() !== 1) {
    throw new Error(
      'Expected one Chromium certificate page',
    );
  }

  const contents = pdf
    .getPage(0)
    .node
    .Contents();

  if (!contents) {
    throw new Error(
      'Missing Chromium page contents',
    );
  }

  const streams: PDFRawStream[] = [];

  if (contents instanceof PDFArray) {
    for (
      let index = 0;
      index < contents.size();
      index++
    ) {
      streams.push(
        contents.lookup(
          index,
          PDFRawStream,
        ),
      );
    }
  } else if (contents instanceof PDFRawStream) {
    streams.push(contents);
  } else {
    throw new Error(
      'Unsupported Chromium page stream',
    );
  }

  const source = streams
    .map(stream =>
      Buffer.from(
        decodePDFRawStream(stream).decode(),
      ).toString('latin1'),
    )
    .join('\n');

  const spans: Array<string | undefined> = [];

  const spanPattern =
    /\/Span\s*<<([\s\S]*?)>>\s*BDC\b/g;

  for (const match of source.matchAll(
    spanPattern,
  )) {
    const properties = match[1];

   const actual =
  /\/ActualText\s*(?:<([0-9a-f\s]*)>|\(((?:\\[\s\S]|[^\\()])*)\))/i
    .exec(properties);

if (
  /\/ActualText\b/.test(properties) &&
  !actual
) {
  throw new Error(
    'Unsupported Chromium ActualText encoding',
  );
}

if (!actual) {
  spans.push(undefined);
} else if (actual[1] !== undefined) {
  spans.push(
    decodeChromiumActualText(
      actual[1],
      'hex',
    ),
  );
} else {
  spans.push(
    decodeChromiumActualText(
      actual[2],
      'literal',
    ),
  );
}
  }

  const actualCount = [
    ...source.matchAll(/\/ActualText\b/g),
  ].length;

  if (
    actualCount !==
    spans.filter(value => value !== undefined)
      .length
  ) {
    throw new Error(
      'Unresolved Chromium ActualText properties',
    );
  }

  return spans;
}

function chromiumGeometry(
  geometry: ChromiumInspectionLine[],
  text: string,
  direction: string,
): ChromiumInspectionLine {
  if (geometry.length === 0) {
    throw new Error(
      'Semantic text has no painted geometry',
    );
  }

  const left = Math.min(
    ...geometry.map(item => item.x),
  );

  const bottom = Math.min(
    ...geometry.map(item => item.y),
  );

  const right = Math.max(
    ...geometry.map(
      item => item.x + item.width,
    ),
  );

  const top = Math.max(
    ...geometry.map(
      item => item.y + item.height,
    ),
  );

  return {
    text,

    x: left,

    y: bottom,

    width: right - left,

    height: top - bottom,

    direction,
  };
}

function resolveChromiumFrame(
  frame: ChromiumInspectionFrame,
): ChromiumSemanticPart[] {
  const geometry = frame.parts.flatMap(
    part => part.geometry,
  );

  if (frame.actual !== undefined) {
    if (
      geometry.length === 0 ||
      !geometry.some(
        item =>
          item.text.length > 0 &&
          item.height > 0,
      )
    ) {
      throw new Error(
        'Chromium ActualText has no corresponding text',
      );
    }

    return [
      {
        text: frame.actual,

        geometry,

        eol: frame.parts.some(
          part => part.eol,
        ),
      },
    ];
  }

  if (frame.tag !== 'ReversedChars') {
    return frame.parts;
  }

  if (!frame.parts.length) {
    throw new Error(
      'Empty Chromium ReversedChars sequence',
    );
  }

  const ordered: ChromiumSemanticPart[] = [];

  for (
    let index = frame.parts.length - 1;
    index >= 0;
    index--
  ) {
    ordered.push(frame.parts[index]);
  }

  const text = ordered
    .map(part => part.text)
    .join('')
    .normalize('NFC');

  if (!text || /[\0\ufffd]/u.test(text)) {
    throw new Error(
      'Invalid Chromium RTL semantic sequence',
    );
  }

  return [
    {
      text,

      geometry: [
        chromiumGeometry(
          geometry,

          text,

          'rtl',
        ),
      ],

      eol: frame.parts.some(
        part => part.eol,
      ),
    },
  ];
}

function assembleChromiumSemantics(
  parts: ChromiumSemanticPart[],
): {
  text: string;
  semanticLines: ChromiumInspectionLine[];
} {
  const semanticLines: ChromiumInspectionLine[] =
    [];


  const output: string[] = [];

 const isArabic = (
  part: ChromiumSemanticPart,
): boolean =>
  /\p{Script=Arabic}/u.test(part.text) &&
  !/\p{Script=Latin}/u.test(part.text);

  let index = 0;

  while (index < parts.length) {
    const current = parts[index];

    if (!isArabic(current)) {
      output.push(
        current.text +
        (current.eol ? '\n' : ''),
      );

      semanticLines.push(
        ...current.geometry,
      );

      index++;
      continue;
    }

    const firstGeometry = chromiumGeometry(
      current.geometry,
      current.text,
      'rtl',
    );

    const words: ChromiumInspectionLine[] = [
      firstGeometry,
    ];

    let end = index + 1;

    while (end < parts.length) {
      let candidateIndex = end;

      while (
        candidateIndex < parts.length &&
        /^\s*$/u.test(
          parts[candidateIndex].text,
        ) &&
        !parts[candidateIndex].eol
      ) {
        candidateIndex++;
      }

      if (candidateIndex >= parts.length) {
        break;
      }

      const candidate = parts[candidateIndex];

      if (!isArabic(candidate)) {
        break;
      }

      const geometry = chromiumGeometry(
        candidate.geometry,

        candidate.text,

        'rtl',
      );

     const baselineTolerance = Math.max(
  1,

  Math.min(
    firstGeometry.height,
    geometry.height,
  ) * 0.4,
);

      if (
        Math.abs(
          geometry.y - firstGeometry.y,
        ) > baselineTolerance
      ) {
        break;
      }

      words.push(geometry);

      end = candidateIndex + 1;
    }

    words.sort(
      (left, right) =>
        right.x - left.x,
    );

   const logical = words
  .map(word => word.text.trim())
  .filter(text => text.length > 0)
  .join(' ');

    semanticLines.push(
      chromiumGeometry(
        words,

        logical,

        'rtl',
      ),
    );

   output.push(' ', logical, ' ');

    if (parts[end - 1].eol) {
      output.push('\n');
    }

    index = end;
  }

  return {
    text: output
      .join('')
      .normalize('NFC')
      .replace(/\s+/gu, ' ')
      .trim(),

    semanticLines,
  };
}

export async function inspectChromiumPdf(
  bytes: Buffer,
) {
  expect(Buffer.isBuffer(bytes)).toBe(true);

  expect(
    bytes.subarray(0, 5).toString(),
  ).toBe('%PDF-');

  const loadingTask = getDocument({
    data: new Uint8Array(bytes),

    useSystemFonts: false,
  });

  try {
    const document =
      await loadingTask.promise;

    expect(document.numPages).toBe(1);

    const page = await document.getPage(1);

    const viewport = page.getViewport({
      scale: 1,
    });

  const spanSemantics =
  await readChromiumSpanSemantics(bytes);

const content =
  await page.getTextContent({
    includeMarkedContent: true,
  });

    const rawLines: ChromiumInspectionLine[] =
      [];

    const root: ChromiumInspectionFrame = {
      tag: 'Document',
      parts: [],
    };

    const stack: ChromiumInspectionFrame[] = [
      root,
    ];

    let spanIndex = 0;

    for (const item of content.items) {
      const current = stack[stack.length - 1];

      if ('str' in item) {
        const line: ChromiumInspectionLine = {
          text: item.str,

          x: item.transform[4],

          y: item.transform[5],

          width: item.width,

          height: item.height,

          direction: item.dir,
        };

        if (
          !Number.isFinite(line.x) ||
          !Number.isFinite(line.y) ||
          !Number.isFinite(line.width) ||
          !Number.isFinite(line.height)
        ) {
          throw new Error(
            'Invalid Chromium text geometry',
          );
        }

      const hasInvalidMapping =
  /[\0\ufffd]/u.test(item.str);

const hasSemanticReplacement =
  stack.some(
    frame => frame.actual !== undefined,
  );

if (
  hasInvalidMapping &&
  !hasSemanticReplacement
) {
  throw new Error(
    'Invalid Chromium painted text without semantic replacement',
  );
}

        rawLines.push(line);

        current.parts.push({
          text: item.str.normalize('NFKC'),

          geometry: [line],

          eol: item.hasEOL,
        });

        continue;
      }

      const marker = item as {
        type: string;
        tag?: string | null;
      };

      if (
        marker.type === 'beginMarkedContent' ||
        marker.type === 'beginMarkedContentProps'
      ) {
        if (!marker.tag) {
          throw new Error(
            'Missing Chromium marked-content tag',
          );
        }

        const frame: ChromiumInspectionFrame = {
          tag: marker.tag,
          parts: [],
        };

        if (
          marker.tag === 'Span' &&
          marker.type === 'beginMarkedContentProps'
        ) {
          if (
            spanIndex >= spanSemantics.length
          ) {
            throw new Error(
              'Chromium Span count exceeds PDF properties',
            );
          }

          frame.actual =
            spanSemantics[spanIndex++];
        }

        stack.push(frame);
        continue;
      }

      if (marker.type === 'endMarkedContent') {
        if (stack.length === 1) {
          throw new Error(
            'Unexpected Chromium marked-content end',
          );
        }

        const completed = stack.pop()!;

        const parent = stack[stack.length - 1];

        parent.parts.push(
          ...resolveChromiumFrame(completed),
        );

        continue;
      }

      throw new Error(
        'Unsupported Chromium marked-content item',
      );
    }

    if (stack.length !== 1) {
      throw new Error(
        'Unclosed Chromium marked content',
      );
    }

    if (spanIndex !== spanSemantics.length) {
      throw new Error(
        'Chromium ActualText alignment mismatch',
      );
    }

    const {
      text,
      semanticLines,
    } = assembleChromiumSemantics(
      root.parts,
    );

    expect(text.length).toBeGreaterThan(0);

    expect(text).not.toMatch(/[\0\ufffd]/u);

    const lines = [
      ...rawLines,

      ...semanticLines.filter(
        line =>
          line.direction === 'rtl' &&
          /\p{Script=Arabic}/u.test(line.text),
      ),
    ];

    return {
      text,

      lines,

      rawLines,

      semanticLines,

      width: viewport.width,

      height: viewport.height,

      pageCount: document.numPages,
    };
  } finally {
    await loadingTask.destroy();
  }
}

export function breakChromiumFont(
  service: CertificateChromiumRendererService,
  mode: 'missing' | 'corrupt',
) {
  const loader = service as unknown as {
    loadFonts(): Record<
      'serif' | 'italic' | 'sans' | 'arabic',
      Buffer
    >;
  };

  const fonts = loader.loadFonts();

  return jest
    .spyOn(loader, 'loadFonts')
    .mockImplementation(() => {
      if (mode === 'missing') {
        throw new Error(
          'ENOENT private certificate font path',
        );
      }

      return {
        ...fonts,

        arabic: Buffer.from('invalid TTF'),
      };
    });
}