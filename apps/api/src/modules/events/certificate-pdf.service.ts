import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import PDFDocument from 'pdfkit';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  EventCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  CertificateChromiumRendererService,
} from './certificate-chromium-renderer.service';

import {
  CUSTOM_CERTIFICATE_TEMPLATE_VERSION,
} from './certificate-html-template';

interface CertificateBidiEmbedding {
  levels: Uint8Array;

  paragraphs: Array<{
    start: number;
    end: number;
    level: number;
  }>;
}

interface CertificateBidi {
  getEmbeddingLevels(
    text: string,
  ): CertificateBidiEmbedding;

  getReorderedIndices(
    text: string,
    embedding: CertificateBidiEmbedding,
    start?: number,
    end?: number,
  ): number[];

  getMirroredCharacter(
    character: string,
  ): string | null;
}

const certificateBidi = (
  require('bidi-js') as () => CertificateBidi
)();

const certificateGraphemes = new Intl.Segmenter(
  'und',
  {
    granularity: 'grapheme',
  },
);

interface CertificateTextRun {
  text: string;
  displayText: string;
  font: string;
  level: number;
  start: number;
  end: number;
  width: number;
  offset: number;
  arabic: boolean;
}

interface CertificateTextLine {
  runs: CertificateTextRun[];
  width: number;
  height: number;
  baseline: number;
}

interface CertificateTextPlan {
  lines: CertificateTextLine[];
  height: number;
}

export interface CertificatePdfData {
  id: string;

  certificateNumber: string;

  recipientName: string;

  participationType: 'ATTENDEE' | 'ORGANIZER';

  event: {
    title: string;
    startsAt: string;
    endsAt: string | null;
    startDate: string | null;
    endDate: string | null;
  };

  primaryClub: {
    id: string;
    name: string;
  };

  collaboratingClubs: Array<{
    id: string;
    name: string;
  }>;

  issuedAt: string;

  templateVersion: string;
  certificateConfiguration?: EventCertificateConfiguration;
}

const TEMPLATE_VERSION = 'clubhub-certificate-v1';

const COLORS = {
  paper: '#fffdf7',
  ink: '#1a1028',
  muted: '#5d5470',
  seal: '#f6f1e9',
  accent: '#8a5a24',
};

@Injectable()
export class CertificatePdfService {
  constructor(
  private readonly chromiumRenderer:
    CertificateChromiumRendererService,
) {}
  private unavailable(): never {
    throw new InternalServerErrorException({
      code: 'CERTIFICATE_RENDERING_UNAVAILABLE',

      message:
        'The certificate document is currently unavailable.',
    });
  }

  private loadFonts() {
    const fontDir = resolve(
      __dirname,
      '../../../assets/certificates/v1/fonts',
    );

    return {
      serif: readFileSync(
        resolve(
          fontDir,
          'InstrumentSerif-Regular.ttf',
        ),
      ),

      italic: readFileSync(
        resolve(
          fontDir,
          'InstrumentSerif-Italic.ttf',
        ),
      ),

      sans: readFileSync(
        resolve(
          fontDir,
          'HankenGrotesk.ttf',
        ),
      ),

      arabic: readFileSync(
  resolve(
    fontDir,
    'NotoNaskhArabic.ttf',
  ),
),
    };
  }

 isTemplateAvailable(
  templateVersion: string,
): boolean {
  if (templateVersion !== TEMPLATE_VERSION) {
    return false;
  }

  try {
    const fonts = this.loadFonts();

    const probe = new PDFDocument({
      autoFirstPage: false,
      margin: 0,
    });

    for (const font of Object.values(fonts)) {
      probe
        .font(font)
        .fontSize(20);

      const width =
        probe.widthOfString('ClubHub');

      if (
        !Number.isFinite(width) ||
        width <= 0
      ) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

assertTemplateAvailable(
  templateVersion: string,
): void {
  if (!this.isTemplateAvailable(templateVersion)) {
    this.unavailable();
  }
}

async isDocumentAvailable(
  templateVersion: string,
): Promise<boolean> {
  if (
    templateVersion ===
    CUSTOM_CERTIFICATE_TEMPLATE_VERSION
  ) {
    return this.chromiumRenderer
      .isTemplateAvailable(templateVersion);
  }

  return this.isTemplateAvailable(
    templateVersion,
  );
}

async assertDocumentAvailable(
  templateVersion: string,
): Promise<void> {
  if (
    templateVersion ===
    CUSTOM_CERTIFICATE_TEMPLATE_VERSION
  ) {
    await this.chromiumRenderer
      .assertTemplateAvailable(templateVersion);

    return;
  }

  this.assertTemplateAvailable(
    templateVersion,
  );
}

  private formatCalendarDate(
    value: string,
  ): string {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(
      new Date(`${value}T12:00:00.000Z`),
    );
  }

  private localCalendarDate(
    value: string,
  ): string {
    const parts =
      new Intl.DateTimeFormat('en-GB', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Asia/Hebron',
      }).formatToParts(new Date(value));

    const get = (type: string) =>
      parts.find(part => part.type === type)
        ?.value;

    return `${get('year')}-${get('month')}-${get('day')}`;
  }

  private eventDate(
    certificate: CertificatePdfData,
  ): string {
    const start =
      certificate.event.startDate ??
      this.localCalendarDate(
        certificate.event.startsAt,
      );

    const end =
      certificate.event.endDate ??
      (
        certificate.event.endsAt
          ? this.localCalendarDate(
              certificate.event.endsAt,
            )
          : null
      );

    const formattedStart =
      this.formatCalendarDate(start);

    if (!end || end === start) {
      return formattedStart;
    }

    return (
      `${formattedStart} – ` +
      this.formatCalendarDate(end)
    );
  }

  private monogram(name: string): string {
    return Array.from(
      name
        .trim()
        .split(/\s+/)
        .map(word => Array.from(word)[0] ?? '')
        .join('')
        .toUpperCase(),
    )
      .slice(0, 4)
      .join('');
  }

  private containsArabic(
    text: string,
  ): boolean {
    return /\p{Script=Arabic}/u.test(text);
  }

  private createCertificateLine(
    doc: PDFKit.PDFDocument,
    paragraph: string,
    embedding: CertificateBidiEmbedding,
    start: number,
    endExclusive: number,
    defaultFont: string,
    size: number,
  ): CertificateTextLine {
    const fragment = paragraph.slice(
      start,
      endExclusive,
    );

    const runs: CertificateTextRun[] = [];

    let previousKind = '';

    for (const entry of certificateGraphemes.segment(fragment)) {
      const value = entry.segment;
      const absoluteStart = start + entry.index;
      const absoluteEnd = absoluteStart + value.length;

      const level =
        embedding.levels[absoluteStart] ?? 0;

      const arabicLetter =
        /\p{Script=Arabic}/u.test(value) &&
        /\p{L}/u.test(value);

      const arabicMark =
        /^[\p{M}\u200c\u200d]+$/u.test(value);

      const whitespace =
        /^\s+$/u.test(value);

      const arabicSymbol =
        /[\u0600-\u0605\u0609-\u060d\u061b\u061e\u061f\u0660-\u066d\u06f0-\u06f9]/u
          .test(value);

      const previous = runs.at(-1);

      const arabic =
        arabicLetter ||
        (
          arabicMark &&
          previous?.arabic === true
        );

      const kind = whitespace
        ? 'space'
        : arabic
          ? 'arabic'
          : arabicSymbol
            ? 'arabic-symbol'
            : /^[\p{L}\p{M}\p{N}]+$/u.test(value)
              ? 'latin'
              : 'punctuation';

      const font =
        arabic || arabicSymbol
          ? 'Arabic'
          : defaultFont;

      const displayText =
        kind === 'punctuation' &&
        level % 2 === 1
          ? certificateBidi.getMirroredCharacter(
              value,
            ) ?? value
          : value;

      const canMerge =
        previous !== undefined &&
        previous.level === level &&
        previous.font === font &&
        previousKind === kind &&
        kind !== 'punctuation';

      if (canMerge) {
        previous.text += value;
        previous.displayText += displayText;
        previous.end = absoluteEnd;
      } else {
        runs.push({
          text: value,
          displayText,
          font,
          level,
          start: absoluteStart,
          end: absoluteEnd,
          width: 0,
          offset: 0,
          arabic,
        });
      }

      previousKind = kind;
    }

    if (runs.length === 0) {
      doc.font(defaultFont).fontSize(size);

      const height = doc.currentLineHeight();

      return {
        runs,
        width: 0,
        height,
        baseline: height * 0.8,
      };
    }

    const visualIndices =
      certificateBidi.getReorderedIndices(
        paragraph,
        embedding,
        start,
        endExclusive - 1,
      );

    const ranks = new Map<number, number>();

    for (const index of visualIndices) {
      if (
        index >= start &&
        index < endExclusive
      ) {
        ranks.set(index, ranks.size);
      }
    }

    const visualRank = (
      run: CertificateTextRun,
    ): number => {
      let result = Number.POSITIVE_INFINITY;

      for (
        let index = run.start;
        index < run.end;
        index++
      ) {
        const rank = ranks.get(index);

        if (rank !== undefined) {
          result = Math.min(result, rank);
        }
      }

      if (!Number.isFinite(result)) {
        throw new Error(
          'Unresolved certificate text direction',
        );
      }

      return result;
    };

    const visualRuns = [...runs].sort(
      (left, right) =>
        visualRank(left) - visualRank(right),
    );

    let width = 0;
    let ascent = 0;
    let descent = 0;

    for (const run of visualRuns) {
      doc.font(run.font).fontSize(size);

      run.width = doc.widthOfString(
        run.displayText,
        {
          features: [],
        },
      );

      if (
        !Number.isFinite(run.width) ||
        run.width < 0
      ) {
        throw new Error(
          'Invalid certificate run width',
        );
      }

      run.offset = width;
      width += run.width;

      const metrics = (
        doc as unknown as {
          _font: {
            ascender: number;
            descender: number;
          };
        }
      )._font;

      const runAscent =
        metrics.ascender * size / 1000;

      const runDescent =
        -metrics.descender * size / 1000;

      if (
        !Number.isFinite(runAscent) ||
        !Number.isFinite(runDescent)
      ) {
        throw new Error(
          'Invalid certificate font metrics',
        );
      }

      ascent = Math.max(ascent, runAscent);
      descent = Math.max(descent, runDescent);
    }

    return {
      runs,
      width,
      height: ascent + descent,
      baseline: ascent,
    };
  }

  private createCertificatePlan(
    doc: PDFKit.PDFDocument,
    text: string,
    defaultFont: string,
    size: number,
    maximumWidth: number,
    lineGap = 3,
  ): CertificateTextPlan {
    const lines: CertificateTextLine[] = [];

    const paragraphs = text.split(
      /\r\n|\r|\n/u,
    );

    for (const paragraph of paragraphs) {
      if (!paragraph.length) {
        doc.font(defaultFont).fontSize(size);

        const height = doc.currentLineHeight();

        lines.push({
          runs: [],
          width: 0,
          height,
          baseline: height * 0.8,
        });

        continue;
      }

      const embedding =
        certificateBidi.getEmbeddingLevels(
          paragraph,
        );

      const lineFor = (
        start: number,
        end: number,
      ) =>
        this.createCertificateLine(
          doc,
          paragraph,
          embedding,
          start,
          end,
          defaultFont,
          size,
        );

      const segments = [
        ...certificateGraphemes.segment(
          paragraph,
        ),
      ];

      let first = 0;

      while (first < segments.length) {
        while (
          first < segments.length &&
          /^\s+$/u.test(segments[first].segment)
        ) {
          first++;
        }

        if (first === segments.length) {
          break;
        }

        const start = segments[first].index;

        let best = first;
        let lastBreak = first;
        let cursor = first;

        while (cursor < segments.length) {
          const item = segments[cursor];

          const end =
            item.index + item.segment.length;

          const atBoundary =
            cursor + 1 === segments.length ||
            /^\s+$/u.test(
              segments[cursor + 1].segment,
            ) ||
            /^\s+$/u.test(item.segment);

          if (!atBoundary) {
            cursor++;
            continue;
          }

          const candidate = lineFor(start, end);

          if (candidate.width > maximumWidth) {
            break;
          }

          best = cursor + 1;

          if (!/^\s+$/u.test(item.segment)) {
            lastBreak = best;
          }

          cursor++;
        }

        if (lastBreak > first) {
          best = lastBreak;
        }

        if (best === first) {
          let low = first + 1;
          let high = Math.min(
            cursor + 1,
            segments.length,
          );

          while (low <= high) {
            const middle = Math.floor(
              (low + high) / 2,
            );

            const item = segments[middle - 1];

            const candidate = lineFor(
              start,
              item.index + item.segment.length,
            );

            if (candidate.width <= maximumWidth) {
              best = middle;
              low = middle + 1;
            } else {
              high = middle - 1;
            }
          }

          if (best === first) {
            throw new Error(
              'Certificate grapheme exceeds available width',
            );
          }
        }

        const last = segments[best - 1];

        const line = lineFor(
          start,
          last.index + last.segment.length,
        );

        if (line.width > maximumWidth + 0.001) {
          throw new Error(
            'Certificate line exceeds available width',
          );
        }

        lines.push(line);

        first = best;
      }
    }

    return {
      lines,

      height:
        lines.reduce(
          (sum, line) => sum + line.height,
          0,
        ) +
        Math.max(0, lines.length - 1) *
          lineGap,
    };
  }

  private paintCertificatePlan(
    doc: PDFKit.PDFDocument,
    plan: CertificateTextPlan,
    centerX: number,
    top: number,
    size: number,
    lineGap = 3,
  ): void {
    let y = top;

    for (const line of plan.lines) {
      const left = centerX - line.width / 2;

      doc.markContent('ClubHubLine');

      try {
        for (const run of line.runs) {
          doc.font(run.font).fontSize(size);

          const semantic =
            run.arabic ||
            run.displayText !== run.text;

          if (semantic) {
            doc.markContent('Span', {
              actual: run.text,
            });
          }

          try {
            doc.text(
              run.displayText,

              left + run.offset,

              y + line.baseline,

              {
                lineBreak: false,
                baseline: 'alphabetic',
                features: [],
              },
            );
          } finally {
            if (semantic) {
              doc.endMarkedContent();
            }
          }
        }
      } finally {
        doc.endMarkedContent();
      }

      y += line.height + lineGap;
    }
  }

  async render(
    certificate: CertificatePdfData,
  ): Promise<Buffer> {

    if (
  certificate.templateVersion ===
  CUSTOM_CERTIFICATE_TEMPLATE_VERSION
) {
  return this.chromiumRenderer.render(
    certificate,
  );
}
    if (
      certificate.templateVersion !==
      TEMPLATE_VERSION
    ) {
      this.unavailable();
    }

    try {
      const fonts = this.loadFonts();

      const doc = new PDFDocument({
        autoFirstPage: false,

        margin: 0,

        compress: true,

        info: {
          Title: 'Certificate of Participation',

          Author: 'ClubHub',

          CreationDate:
            new Date(certificate.issuedAt),

          ModDate:
            new Date(certificate.issuedAt),
        },
      });

      doc.registerFont('Serif', fonts.serif);

      doc.registerFont('SerifItalic', fonts.italic);

      doc.registerFont('Sans', fonts.sans);
doc.registerFont('Arabic', fonts.arabic);
      const message =
        certificate.participationType === 'ORGANIZER'
          ? 'In recognition of your contribution as an organizer of'
          : 'In recognition of your participation in';

      const clubNames = [
        certificate.primaryClub.name,

        ...certificate.collaboratingClubs.map(
          club => club.name,
        ),
      ].join(' · ');

      const sections = [
        {
          text: clubNames,
          font: 'Sans',
          size: 25,
          color: COLORS.muted,
          gap: 14,
        },
        {
          text: 'Certificate of Participation',
          font: 'Serif',
          size: 64,
          color: COLORS.ink,
          gap: 20,
        },
        {
          text: 'Presented to',
          font: 'Sans',
          size: 22,
          color: COLORS.ink,
          gap: 3,
        },
        {
          text: certificate.recipientName,
          font: 'SerifItalic',
          size: 52,
          color: COLORS.ink,
          gap: 18,
        },
        {
          text: message,
          font: 'Sans',
          size: 22,
          color: COLORS.ink,
          gap: 4,
        },
        {
          text: certificate.event.title,
          font: 'Sans',
          size: 25,
          color: COLORS.ink,
          gap: 24,
        },
      ];

      const width = 1120;
      const textWidth = 900;

      const options = {
        width: textWidth,

        align: 'center' as const,

        lineGap: 3,
      };

      const measured = sections.map(section => {
        if (!this.containsArabic(section.text)) {
          doc
            .font(section.font)
            .fontSize(section.size);

          return {
            ...section,

            plan: null,

            height: doc.heightOfString(
              section.text,
              options,
            ),
          };
        }

        const plan = this.createCertificatePlan(
          doc,
          section.text,
          section.font,
          section.size,
          textWidth,
        );

        return {
          ...section,

          plan,

          height: plan.height,
        };
      });

      const date = this.eventDate(certificate);

      doc.font('Sans').fontSize(22);

      const dateHeight = doc.heightOfString(
        date,
        options,
      );

      const contentHeight = measured.reduce(
        (sum, section) =>
          sum + section.height + section.gap,

        0,
      );

      const height = Math.max(
        620,
        Math.ceil(
          257 + contentHeight + dateHeight,
        ),
      );

      doc.addPage({
        size: [width, height],
        margin: 0,
      });

      const chunks: Buffer[] = [];

      const result = new Promise<Buffer>(
        (resolvePdf, rejectPdf) => {
          doc.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });

          doc.once('end', () => {
            resolvePdf(Buffer.concat(chunks));
          });

          doc.once('error', rejectPdf);
        },
      );

      // Ivory certificate background.
      doc
        .rect(0, 0, width, height)
        .fill(COLORS.paper);

      // Classic outer border.
      doc
        .lineWidth(1.5)
        .strokeColor(COLORS.accent)
        .rect(
          24,
          24,
          width - 48,
          height - 48,
        )
        .stroke();

      // Classic inner border.
      doc.save();

      doc
        .strokeOpacity(0.4)
        .lineWidth(1)
        .rect(
          30,
          30,
          width - 60,
          height - 60,
        )
        .stroke();

      doc.restore();

      // Decorative corner accents.
      const corners = [
        [24, 24, 1, 1],

        [width - 24, 24, -1, 1],

        [24, height - 24, 1, -1],

        [width - 24, height - 24, -1, -1],
      ];

      for (const [x, y, dx, dy] of corners) {
        doc
          .lineWidth(3)
          .strokeColor(COLORS.accent)
          .moveTo(x, y + dy * 24)
          .lineTo(x, y)
          .lineTo(x + dx * 24, y)
          .stroke();
      }

      // Award emblem.
      doc
        .circle(width / 2, 104, 34)
        .lineWidth(1.5)
        .fillAndStroke(
          COLORS.seal,
          COLORS.accent,
        );

      doc.save();

      doc
        .translate(width / 2 - 15, 89)
        .scale(1.25)
        .lineWidth(1.5)
        .lineJoin('round')
        .strokeColor(COLORS.ink);

      doc.circle(12, 8, 7).stroke();

      doc
        .moveTo(8.21, 13.89)
        .lineTo(7, 23)
        .lineTo(12, 20)
        .lineTo(17, 23)
        .lineTo(15.79, 13.88)
        .stroke();

      doc.restore();

      // Main certificate text.
      let y = 150;

      const textX =
        (width - textWidth) / 2;

      for (const section of measured) {
        doc
          .font(section.font)
          .fontSize(section.size)
          .fillColor(section.color);

        if (section.plan) {
          this.paintCertificatePlan(
            doc,

            section.plan,

            width / 2,

            y,

            section.size,
          );
        } else {
          doc.text(
            section.text,

            textX,

            y,

            options,
          );
        }

        y += section.height + section.gap;
      }

      // Accent divider.
      doc
        .rect(width / 2 - 38, y, 76, 2)
        .fill(COLORS.accent);

      // Authoritative event date.
      doc
        .font('Sans')
        .fontSize(22)
        .fillColor(COLORS.muted)
        .text(
          date,
          textX,
          y + 12,
          options,
        );

      // Primary-club monogram seal.
      const sealX = width - 76;
      const sealY = height - 76;

      doc
        .circle(sealX, sealY, 32)
        .lineWidth(2.5)
        .fillAndStroke(
          COLORS.seal,
          COLORS.accent,
        );

      doc
        .circle(sealX, sealY, 26)
        .lineWidth(1)
        .dash(2.25, { space: 2.25 })
        .strokeColor(COLORS.accent)
        .stroke()
        .undash();

      const monogram =
        this.monogram(
          certificate.primaryClub.name,
        );

      doc.fillColor(COLORS.ink);

      let monogramSize = 25;

      if (this.containsArabic(monogram)) {
        const measureMonogram = (
          size: number,
        ): CertificateTextPlan =>
          this.createCertificatePlan(
            doc,

            monogram,

            'SerifItalic',

            size,

            Number.MAX_SAFE_INTEGER,

            0,
          );

        let monogramPlan =
          measureMonogram(monogramSize);

        while (
          monogramSize > 1 &&
          (
            monogramPlan.lines.length !== 1 ||
            monogramPlan.lines[0].width > 44 ||
            monogramPlan.height > 44
          )
        ) {
          monogramSize -= 0.5;

          monogramPlan =
            measureMonogram(monogramSize);
        }

        if (
          monogramPlan.lines.length !== 1 ||
          monogramPlan.lines[0].width > 44 ||
          monogramPlan.height > 44
        ) {
          throw new Error(
            'Certificate monogram exceeds seal bounds',
          );
        }

        this.paintCertificatePlan(
          doc,

          monogramPlan,

          sealX,

          sealY - monogramPlan.height / 2,

          monogramSize,

          0,
        );
      } else {
        doc
          .font('SerifItalic')
          .fontSize(monogramSize);

        while (
          doc.widthOfString(monogram) > 44 &&
          monogramSize > 1
        ) {
          monogramSize -= 0.5;

          doc.fontSize(monogramSize);
        }

        const monogramWidth =
          doc.widthOfString(monogram);

        const monogramHeight =
          doc.currentLineHeight();

        if (monogramWidth > 44) {
          throw new Error(
            'Certificate monogram exceeds seal bounds',
          );
        }

        doc.text(
          monogram,

          sealX - monogramWidth / 2,

          sealY - monogramHeight / 2,

          {
            lineBreak: false,
          },
        );
      }

      doc.end();

      return await result;
    } catch {
      this.unavailable();
    }
  }
}