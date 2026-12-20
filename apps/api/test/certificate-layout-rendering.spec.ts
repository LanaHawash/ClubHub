import { chromium, type Browser } from 'playwright';
import { buildCertificateHtml } from '../src/modules/events/certificate-html-template';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import type { CertificateLayout, EventCertificateConfiguration } from '../src/shared/events/event-certificate-configuration';
import { customCertificate } from './helpers/custom-certificate';
import { sample, attendee, organizer } from './helpers/certificate-rendering-samples';
import { inspectChromiumPdf } from './helpers/chromium-certificate-pdf';

jest.setTimeout(90000);
const layouts: CertificateLayout[] = ['classic', 'midnight', 'ribbon'];
const design = (layout: CertificateLayout): EventCertificateConfiguration => ({
  ...customCertificate(), layout,
  appearance: { ...customCertificate().appearance, trimColor: '#123456' },
});

// CSS-only probes use placeholder bytes. PDF tests use the production font loader.
const fonts = {
  serif: Buffer.from('serif'), italic: Buffer.from('italic'),
  sans: Buffer.from('sans'), arabic: Buffer.from('arabic'),
};

describe('Certificate frames', () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); });
  afterAll(async () => { await browser?.close(); });

  async function styles(data = sample()) {
    const page = await browser.newPage({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' });
    try {
      await page.route('**/*', route => route.abort());
      await page.setContent(buildCertificateHtml(data, fonts));
      return await page.locator('.frame').evaluate(frame => {
        const css = getComputedStyle(frame);
        const seal = getComputedStyle(frame.querySelector('.emblem')!);
        const ribbon = getComputedStyle(frame, '::before');
        return {
          border: css.borderTopStyle, trim: css.borderTopColor,
          paper: getComputedStyle(frame.parentElement!).backgroundColor,
          ink: css.color, seal: seal.borderTopColor, fill: seal.backgroundColor,
          radius: css.borderTopLeftRadius, shadow: css.boxShadow,
          ribbon: ribbon.clipPath, fabric: ribbon.backgroundColor,
          extent: parseFloat(ribbon.left) + parseFloat(ribbon.width) +
            parseFloat(ribbon.borderLeftWidth) + parseFloat(ribbon.borderRightWidth),
          gutter: parseFloat(css.paddingLeft),
        };
      });
    } finally {
      await page.close();
    }
  }

  it('retains classic paper, ink, double border and emblem without trim', async () => {
    expect(await styles()).toMatchObject({
      paper: 'rgb(255, 253, 247)', ink: 'rgb(26, 16, 40)',
      border: 'double', trim: 'rgb(138, 90, 36)', seal: 'rgb(138, 90, 36)',
      radius: '0px', shadow: 'none', ribbon: 'none',
    });
  });

  it.each(layouts)('applies independent colors and frame geometry for %s', async layout => {
    const css = await styles(sample({ certificateConfiguration: design(layout) }));
    expect(css).toMatchObject({
      border: 'double', trim: 'rgb(18, 52, 86)', paper: 'rgb(240, 241, 242)',
      ink: 'rgb(18, 35, 52)', seal: 'rgb(171, 18, 205)',
    });
    if (layout === 'midnight') {
      expect(css.radius).toBe('28px');
      expect(css.shadow).toContain('inset');
      expect(css.fill).toBe(css.seal);
    } else if (layout === 'ribbon') {
      expect(css.ribbon).toContain('polygon(');
      expect(css.fabric).toBe(css.seal);
      expect(css.extent).toBeLessThanOrEqual(css.gutter);
    } else {
      expect(css.shadow).toBe('none');
      expect(css.ribbon).toBe('none');
    }
  });

  it('escapes content and rejects class or style injection', () => {
    const data = sample({ certificateConfiguration: design('ribbon'), recipientName: '<script>alert(1)</script>' });
    const html = buildCertificateHtml(data, fonts);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    for (const rule of ["default-src 'none'", "script-src 'none'", "connect-src 'none'", 'font-src data:']) {
      expect(html).toContain(rule);
    }
    for (const extra of [
      { layout: 'classic"><style>body{display:none}</style>' },
      { appearance: { ...design('classic').appearance, trimColor: '#123456;display:none' } },
    ]) {
      const certificateConfiguration = { ...design('classic'), ...extra } as EventCertificateConfiguration;
      expect(() => buildCertificateHtml({ ...data, certificateConfiguration }, fonts)).toThrow();
    }
  });
});

describe.each(layouts)('%s rendered documents', layout => {
  const renderer = new CertificateChromiumRendererService();
  afterAll(async () => { await renderer.onModuleDestroy(); });

  it.each(['ATTENDEE', 'ORGANIZER'] as const)('preserves %s content on one PDF page', async participationType => {
    const configuration = design(layout);
    const data = sample({ participationType, certificateConfiguration: configuration });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const { text, pageCount } = await inspectChromiumPdf(pdf);
    expect(pageCount).toBe(1);
    for (const value of [
      data.recipientName, data.event.title, data.certificateNumber, 'Physics Club', 'Arts Club',
      configuration.title, configuration.presentedToLabel, configuration.presenter!.name,
      configuration.signOff!.name, configuration.description!, configuration.hostingInstitution!,
      configuration.preparedBy!, participationType === 'ATTENDEE' ? attendee : organizer,
    ]) expect(text).toContain(value);
    expect(text).not.toContain(participationType === 'ATTENDEE' ? organizer : attendee);
  });

  it('retains Arabic shaping semantics and mixed directions', async () => {
    const data = sample({
      recipientName: 'ليلى أحمد',
      certificateConfiguration: { ...design(layout), title: 'شهادة مشاركة' },
    });
    data.primaryClub.name = 'نادي العلوم';
    data.event.title = 'Robotics 2026 ورشة';
    const { text, lines } = await inspectChromiumPdf(await renderer.render(data));
    for (const run of ['ليلى أحمد', 'شهادة مشاركة', 'نادي العلوم', 'Robotics 2026', 'ورشة', 'Arts Club']) {
      expect(text).toContain(run);
    }
    expect(lines.some(l => l.direction === 'rtl' && l.text.includes('ليلى'))).toBe(true);
    expect(lines.some(l => l.direction === 'ltr' && l.text.includes('Robotics'))).toBe(true);
  });
});
