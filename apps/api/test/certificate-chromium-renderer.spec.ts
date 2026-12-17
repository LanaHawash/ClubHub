import { chromium, type Browser } from 'playwright';
import { CertificateChromiumRendererService as Renderer } from '../src/modules/events/certificate-chromium-renderer.service';
import { inspectChromiumPdf, breakChromiumFont } from './helpers/chromium-certificate-pdf';
import { unavailable } from './helpers/certificate-pdf';
import { customCertificate } from './helpers/custom-certificate';
import { sample, maximumDesign, v1, v2, attendee, organizer } from './helpers/certificate-rendering-samples';
import PDFDocument from 'pdfkit';
jest.setTimeout(60000);

async function createValidPdfFixture(): Promise<Buffer> {
  const document = new PDFDocument({
    size: 'A4',
  });

  const chunks: Buffer[] = [];

  return new Promise((resolve, reject) => {
    document.on('data', chunk => {
      chunks.push(Buffer.from(chunk));
    });

    document.on('end', () => {
      resolve(Buffer.concat(chunks));
    });

    document.on('error', reject);

    document.text('Certificate renderer test fixture');

    document.end();
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

// Only lifecycle tests use this double. All content assertions use Chromium and PDF.js.
function fakeBrowser() {
const pdf = jest.fn(
  async () => Buffer.from(validPdfFixture),
);
  const close = jest.fn(async () => undefined);
  const abort = jest.fn(async () => undefined);
  const route = jest.fn(async (_pattern: string, block: (r: { abort: typeof abort }) => Promise<void>) => {
    await block({ abort });
  });
  const page = {
    setContent: jest.fn(), emulateMedia: jest.fn(), waitForFunction: jest.fn(),
    locator: () => ({ evaluate: async () => ({ width: 1120, height: 900 }) }), pdf,
  };
  const context = { newPage: async () => page, close, route, setDefaultTimeout: jest.fn() };
  let disconnect = () => {};
  const browser = {
    newContext: jest.fn(async () => context),
    close: jest.fn(async () => undefined),
    on: (event: string, callback: () => void) => {
      if (event === 'disconnected') disconnect = callback;
    },
  };
  return { browser, instance: browser as unknown as Browser, disconnect: () => disconnect(),
    close, route, abort, pdf, page };
}
let validPdfFixture: Buffer;

beforeAll(async () => {
  validPdfFixture =
    await createValidPdfFixture();
});

describe('Chromium certificate rendering', () => {
  let service: Renderer;
  beforeEach(() => { service = new Renderer(); });
  afterEach(async () => {
    jest.useRealTimers();
    try { await service.onModuleDestroy(); } finally { jest.restoreAllMocks(); }
  });

  async function inspect(data = sample()) {
    const result = await inspectChromiumPdf(await service.render(data));
    expect(result.pageCount).toBe(1);
    expect(Math.abs(result.width - 840)).toBeLessThan(2);
    expect(result.height).toBeGreaterThanOrEqual(540);
    expect(result.height).toBeLessThanOrEqual(7503);
    for (const line of result.lines.filter(line => line.text.trim())) {
      expect(line.x).toBeGreaterThanOrEqual(0);
      expect(line.x + line.width).toBeLessThanOrEqual(result.width + 1);
      expect(line.y).toBeGreaterThanOrEqual(0);
      expect(line.y + line.height).toBeLessThanOrEqual(result.height + 1);
    }
    return result;
  }

  it('prints the default attendee certificate, identifiers and local date range', async () => {
    const { text } = await inspect();
    for (const value of ['ClubHub', 'Certificate of Participation', 'Presented to', 'Maya Salem',
      'Physics Club', 'Arts Club', attendee, 'Optics & Light', '31 December 2026', '1 January 2027', 'CH-2026-0042']) {
      expect(text).toContain(value);
    }
    expect(text).not.toContain(organizer);
    expect(text).not.toContain('Prepared by:');
  });

  it('keeps concurrent custom documents isolated including attribution and date settings', async () => {
    const c = customCertificate('Organizer appreciation');
    const [first, second] = await Promise.all([
      inspect(sample({ certificateConfiguration: c, participationType: 'ORGANIZER' })),
      inspect(sample({ recipientName: 'Rami Ali', certificateConfiguration: {
        ...sample().certificateConfiguration!, title: 'Science meeting',
      } })),
    ]);
    for (const value of [c.title, c.presentedToLabel, c.description, c.hostingInstitution,
      c.preparedBy, ...Object.values(c.presenter), ...Object.values(c.signOff), organizer, 'Maya Salem']) {
      expect(first.text).toContain(value);
      expect(second.text).not.toContain(value);
    }
    for (const value of ['Rami Ali', 'Science meeting', attendee, '31 December 2026']) {
      expect(second.text).toContain(value);
      expect(first.text).not.toContain(value);
    }
  });

  it('keeps long identities, maximum content and multiple clubs on one page', async () => {
    const data = sample({
      recipientName: 'Alexandra '.repeat(15).trim(), certificateConfiguration: maximumDesign(),
      collaboratingClubs: Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: 'Partner ' + i })),
    });
    data.event.title = 'Technology '.repeat(6).trim();
    const { text } = await inspect(data);
    for (const value of [data.recipientName, data.event.title, data.certificateConfiguration!.description!,
      ...data.collaboratingClubs.map(c => c.name), data.certificateNumber]) {
      expect(text.replace(/\s/g, '')).toContain(value.replace(/\s/g, ''));
    }
  });

  it('extracts Arabic and mixed runs in both directions without replacement characters', async () => {
    const data = sample({ recipientName: 'ليلى أحمد', certificateConfiguration: customCertificate('شهادة مشاركة') });
    data.primaryClub.name = 'نادي العلوم';
    data.event.title = 'Robotics 2026 ورشة';
    const { text, lines } = await inspect(data);
    for (const run of ['ليلى أحمد', 'شهادة مشاركة', 'نادي العلوم', 'Robotics 2026', 'ورشة', 'Arts Club']) {
      expect(text).toContain(run);
    }
    expect(text).not.toMatch(/[\u0000\uFFFD]/);
    expect(lines.some(l => l.direction === 'rtl' && l.text.includes('ليلى'))).toBe(true);
    expect(lines.some(l => l.direction === 'ltr' && l.text.includes('Robotics'))).toBe(true);
  });

  it('performs real readiness checks only for the supported version', async () => {
    expect(await service.isTemplateAvailable(v2)).toBe(true);
    await expect(service.assertTemplateAvailable(v2)).resolves.toBeUndefined();
    expect(await service.isTemplateAvailable(v1)).toBe(false);
    await expect(service.render(sample({ templateVersion: v1 }))).rejects.toMatchObject({ response: unavailable });
  });

  it.each(['missing', 'corrupt'] as const)('rejects %s assets without exposing paths', async mode => {
    breakChromiumFont(service, mode);
    expect(await service.isTemplateAvailable(v2)).toBe(false);
    await expect(service.assertTemplateAvailable(v2)).rejects.toMatchObject({ response: unavailable });
    await expect(service.render(sample())).rejects.toMatchObject({ response: unavailable });
  });

  it('blocks all network routes and closes a successful context', async () => {
    const f = fakeBrowser();
    jest.spyOn(chromium, 'launch').mockResolvedValue(f.instance);
    await service.render(sample());
    expect(f.browser.newContext).toHaveBeenCalledWith(expect.objectContaining({
      javaScriptEnabled: false, offline: true, serviceWorkers: 'block',
    }));
    expect(f.route).toHaveBeenCalledWith('**/*', expect.any(Function));
    expect(f.abort).toHaveBeenCalledTimes(1);
    expect(f.close).toHaveBeenCalledTimes(1);
  });

  it('clears failed launches and relaunches after a browser disconnect', async () => {
    const a = fakeBrowser(), b = fakeBrowser();
    const launch = jest.spyOn(chromium, 'launch').mockRejectedValueOnce(new Error('private path'))
      .mockResolvedValueOnce(a.instance).mockResolvedValue(b.instance);
    await expect(service.render(sample())).rejects.toMatchObject({ response: unavailable });
    await service.render(sample());
    a.disconnect();
    await service.render(sample());
    a.disconnect();
    await service.render(sample());
    expect(launch).toHaveBeenCalledTimes(3);
    expect(b.pdf).toHaveBeenCalledTimes(2);
    await service.onModuleDestroy();
    expect(b.browser.close).toHaveBeenCalledTimes(1);
  });

  it('shares a pending launch, caps four slots and restores them after failed operations', async () => {
    const f = fakeBrowser(), gate = deferred<Browser>();
    const launch = jest.spyOn(chromium, 'launch').mockReturnValue(gate.promise);
    const pending = Array.from({ length: 4 }, () => service.render(sample()));
    const overflow = service.render(sample());
    const settled = Promise.allSettled(pending);
    gate.resolve(f.instance);
    f.pdf.mockRejectedValueOnce(new Error('private PDF failure'));
    await expect(overflow).rejects.toMatchObject({ status: 503, response: { code: 'CERTIFICATE_RENDERER_BUSY' } });
    expect((await settled).filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(f.close).toHaveBeenCalledTimes(4);
    await Promise.all(Array.from({ length: 4 }, () => service.render(sample())));
    expect(f.close).toHaveBeenCalledTimes(8);
  });

  it.each(['routing', 'content', 'pdf', 'empty', 'invalid'])('closes failed %s contexts and retries', async mode => {
    const f = fakeBrowser();
    jest.spyOn(chromium, 'launch').mockResolvedValue(f.instance);
    const error = new Error('private diagnostic');
    if (mode === 'routing') f.route.mockRejectedValueOnce(error);
    if (mode === 'content') f.page.setContent.mockRejectedValueOnce(error);
    if (mode === 'pdf') f.pdf.mockRejectedValueOnce(error);
    if (mode === 'empty') f.pdf.mockResolvedValueOnce(Buffer.alloc(0));
    if (mode === 'invalid') f.pdf.mockResolvedValueOnce(Buffer.from('HTML'));
    await expect(service.render(sample())).rejects.toMatchObject({ response: unavailable });
    expect(f.close).toHaveBeenCalledTimes(1);
    await service.render(sample());
    expect(f.close).toHaveBeenCalledTimes(2);
  });

  it('does not advertise readiness from a truncated PDF signature alone', async () => {
    const f = fakeBrowser();
    jest.spyOn(chromium, 'launch').mockResolvedValue(f.instance);
    f.pdf.mockResolvedValue(Buffer.from('%PDF-1.7\n'));
    const available = await service.isTemplateAvailable(v2);
    expect(f.close).toHaveBeenCalledTimes(1);
    expect(available).toBe(false);
  });

  it('bounds stalled PDF generation and cleanup and releases the slot', async () => {
    jest.useFakeTimers();
    const f = fakeBrowser();
    jest.spyOn(chromium, 'launch').mockResolvedValue(f.instance);
   f.pdf.mockReturnValueOnce(
  new Promise<never>(() => {}),
);
    f.close.mockReturnValueOnce(new Promise<undefined>(() => {}));
    const rejected = expect(service.render(sample())).rejects.toMatchObject({ response: unavailable });
    await jest.advanceTimersByTimeAsync(14999);
    expect(f.pdf).toHaveBeenCalledTimes(1);
    expect(f.close).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(f.close).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(15000);
    await rejected;
    await Promise.all(Array.from({ length: 4 }, () => service.render(sample())));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('closes a pending browser exactly once on destruction', async () => {
    const gate = deferred<Browser>(), f = fakeBrowser();
    jest.spyOn(chromium, 'launch').mockReturnValue(gate.promise);
    const pending = service.render(sample());
    const shutdown = service.onModuleDestroy();
    gate.resolve(f.instance);
    await Promise.allSettled([pending]);
    await shutdown;
    await service.onModuleDestroy();
    expect(f.browser.close).toHaveBeenCalledTimes(1);
  });
});
