import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  CertificatePdfService,
  type CertificatePdfData,
} from '../src/modules/events/certificate-pdf.service';
import { breakFont, inspectPdf, unavailable } from './helpers/certificate-pdf';
import {
  CertificateChromiumRendererService,
} from '../src/modules/events/certificate-chromium-renderer.service';


const sample: CertificatePdfData = {
  id: 'f492c89f-db38-4707-a01b-66d0c64d1572',
  certificateNumber: 'CH-QA',
  recipientName: "Zoë García O'Neil",
  participationType: 'ATTENDEE',
  primaryClub: { id: 'primary', name: 'World Wide Water Watch' },
  collaboratingClubs: [{ id: 'a', name: 'Music' }, { id: 'b', name: 'Tech' }],
  event: {
    title: 'Math & Art (2026) / 50% <Science>',
    startsAt: '2026-12-31T21:59:59Z',
    endsAt: '2026-12-31T22:00:00Z',
    startDate: null,
    endDate: null,
  },
  issuedAt: '2027-01-02T12:00:00Z',
  templateVersion: 'clubhub-certificate-v1',
};

describe('Certificate PDF output', () => {
const chromiumRenderer =
  new CertificateChromiumRendererService();

const service = new CertificatePdfService(
  chromiumRenderer,
);

afterAll(async () => {
  await chromiumRenderer.onModuleDestroy();
});
  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function render(label: string, fields: Partial<CertificatePdfData> = {}) {
    const bytes = await service.render({ ...sample, ...fields });
    // Export synthetic fixtures before assertions so failed typography is reviewable.
    if (process.env.CLUBHUB_PDF_REVIEW === '1') {
      const dir = join(tmpdir(), 'ClubHub-certificate-review');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, label + '.pdf'), bytes);
    }
    return inspectPdf(bytes);
  }

  it('renders the ready template with the Hebron midnight range and all clubs', async () => {
    expect(service.isTemplateAvailable(sample.templateVersion)).toBe(true);
    const { text } = await render('attendee');
    expect(text).toContain(sample.recipientName);
    expect(text).toContain(sample.event.title);
    expect(text).toContain('World Wide Water Watch · Music · Tech');
    expect(text).toContain('31 December 2026 – 1 January 2027');
  });

  it('uses the Hebron summer date for a single instant', async () => {
    const { text } = await render('summer', {
      event: { ...sample.event, startsAt: '2026-06-30T21:00:00Z', endsAt: null },
    });
    expect(text).toContain('1 July 2026');
    expect(text).not.toContain('30 June');
  });

  it.each(['missing', 'corrupt'] as const)('rejects %s assets safely', async mode => {
    breakFont(service, mode);
    expect(service.isTemplateAvailable(sample.templateVersion)).toBe(false);
    expect(() => service.assertTemplateAvailable(sample.templateVersion)).toThrow();
    // Trigger the Arabic font even when PDFKit opens registered fonts lazily.
    await expect(service.render({ ...sample, recipientName: 'عمر' }))
      .rejects.toMatchObject({ response: unavailable });
  });

  it('rejects unknown versions before document generation', async () => {
    expect(service.isTemplateAvailable('unknown')).toBe(false);
    await expect(service.render({ ...sample, templateVersion: 'unknown' }))
      .rejects.toMatchObject({ response: unavailable });
  });

  it('keeps all wrapped content on one page with explicit calendar dates', async () => {
    const recipientName = 'Alexandra '.repeat(18).trim();
    const title = 'World '.repeat(42).trim();
    const collaboratingClubs = Array.from({ length: 8 }, (_, i) => ({
      id: String(i), name: 'Friends of the Environment ' + i,
    }));
    const { text, lines, height, width } = await render('long', {
      recipientName, collaboratingClubs,
      event: { ...sample.event, title, startDate: '2026-07-01', endDate: '2026-07-02' },
    });
    for (const value of [recipientName, title, ...collaboratingClubs.map(c => c.name)]) {
      expect(text).toContain(value);
    }
    expect(text).toContain('1 July 2026 – 2 July 2026');
    for (const { x, y } of lines) {
      expect(x).toBeGreaterThan(30);
      expect(x).toBeLessThan(width - 30);
      expect(y).toBeGreaterThan(30);
      expect(y).toBeLessThan(height - 30);
    }
  });

  it('paints Arabic words in RTL order across the recipient, title and both clubs', async () => {
    const { text, logicalText } = await render('arabic', {
      recipientName: 'ليلى أحمد',

      event: {
        ...sample.event,
        title: 'يوم العلوم',
      },

      primaryClub: {
        id: 'p',
        name: 'نادي الفنون',
      },

      collaboratingClubs: [
        {
          id: 'c',
          name: 'نادي التقنية',
        },
      ],
    });

    for (const phrase of [
      'ليلى أحمد',
      'يوم العلوم',
      'نادي الفنون',
      'نادي التقنية',
    ]) {
      expect(text).toContain(
        Array.from(phrase).reverse().join(''),
      );

      expect(logicalText).toContain(phrase);
    }
  });

  it('retains Latin runs and Arabic glyphs in mixed fields', async () => {
    const { text, logicalText } = await render('mixed', {
      recipientName: 'عمر Smith',

      event: {
        ...sample.event,
        title: 'Robotics 2026 — ورشة',
      },

      primaryClub: {
        id: 'p',
        name: 'نادي',
      },

      collaboratingClubs: [
        {
          id: 'c',
          name: 'Science Club',
        },
      ],
    });

    for (const run of [
      'Smith',
      'Robotics 2026',
      'Science Club',
      'رمع',
      'ةشرو',
      'يدان',
    ]) {
      expect(text).toContain(run);
    }

    expect(logicalText).toContain(
      'عمر Smith',
    );

    expect(logicalText).toContain(
      'Robotics 2026 — ورشة',
    );

    expect(logicalText).toContain(
      'نادي · Science Club',
    );

    expect(text).toContain(
      'Smith رمع',
    );

    expect(text).toContain(
      'Robotics 2026 — ةشرو',
    );

    expect(text).toContain(
      'Science Club · يدان',
    );
  });

  it.each([
    ['wide', 'World Wide Water Watch', 'WWWW'],
    ['arabic-seal', 'مركز مواهب مجتمع مبدع', 'مممم'],
  ])('centers the %s monogram on a single seal line', async (label, name, initials) => {
    const { lines, width } = await render(label, {
      primaryClub: { id: 'p', name }, collaboratingClubs: [],
    });
    const center = width - 76;
    const seal = lines.filter(line => line.x > center - 32 && line.y < 108);
    expect(seal.map(line => line.text)).toEqual([initials]);
    // Centered origin gives the left half of the advance. Check ink visually too.
    expect(seal[0].x).toBeGreaterThanOrEqual(center - 22.001);
    expect(seal[0].x).toBeLessThan(center);
    expect(Math.abs(seal[0].y - 76)).toBeLessThan(26);
  });
});
