import { chromium, type Browser, type Page } from 'playwright';
import { buildCertificateHtml } from '../src/modules/events/certificate-html-template';
import { customCertificate } from './helpers/custom-certificate';
import { sample, maximumDesign, attendee, organizer, v1 } from './helpers/certificate-rendering-samples';

const fonts = {
  serif: Buffer.from('serif'), italic: Buffer.from('italic'),
  sans: Buffer.from('sans'), arabic: Buffer.from('arabic'),
};
const html = (data = sample()) => buildCertificateHtml(data, fonts);

describe('Custom certificate HTML', () => {
  let browser: Browser;
  let page: Page;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); }, 30000);
  beforeEach(async () => {
    page = await browser.newPage({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' });
    await page.route('**/*', route => route.abort());
  });
  afterEach(async () => { await page?.close(); });
  afterAll(async () => { await browser?.close(); });
  const fields = async (selector: string) =>
    (await page.locator(selector).allTextContents()).map(value => value.trim());

  it('uses the official fields, Hebron calendar range and default recognition', async () => {
    await page.setContent(html());
    expect(await fields('main.certificate > .frame > .brand')).toEqual(['ClubHub']);
    expect(await fields('h1.title')).toEqual(['Certificate of Participation']);
    expect(await fields('.presented-to')).toEqual(['Presented to']);
    expect(await fields('.recipient')).toEqual(['Maya Salem']);
    expect(await fields('.event-title')).toEqual(['Optics & Light']);
    expect(await fields('.clubs > bdi')).toEqual(['Physics Club', 'Arts Club']);
    expect(await fields('.recognition')).toEqual([attendee]);
    expect(await fields('.event-date')).toEqual(['31 December 2026 – 1 January 2027']);
    expect(await fields('.footer bdi[dir=ltr]')).toEqual(['CH-2026-0042']);
    expect(await fields('.description,.attributions,.institution,.prepared-by')).toEqual([]);
  });

  it('renders all custom fields independently of official organizer recognition', async () => {
    const c = customCertificate();
    await page.setContent(html(sample({ participationType: 'ORGANIZER', certificateConfiguration: c })));
    expect(await page.title()).toBe(c.title);
    expect(await fields('h1.title')).toEqual([c.title]);
    expect(await fields('.recognition')).toEqual([organizer]);
    expect(await fields('.description')).toEqual([c.description]);
    expect(await fields('.presented-to')).toEqual([c.presentedToLabel]);
    expect(await fields('.institution')).toEqual([c.hostingInstitution]);
    expect(await fields('.prepared-by')).toEqual(['Prepared by: ' + c.preparedBy]);
    expect(await fields('.event-date')).toEqual([]);
    expect(await fields('.attribution-label')).toEqual(['Presented by', 'Authorized sign-off']);
    expect(await fields('.attribution-name')).toEqual([c.presenter.name, c.signOff.name]);
    expect(await fields('.attribution-detail')).toEqual(['Lecturer', 'Engineering', 'Coordinator', 'Student activities']);
    const styles = await page.locator('.certificate > .frame').evaluate(el => {
      const s = getComputedStyle(el);
      return [s.borderTopStyle, ...['--paper', '--ink', '--accent'].map(k => s.getPropertyValue(k).trim())];
    });
    expect(styles).toEqual(['double', '#F0F1F2', '#122334', '#AB12CD']);
  });

  it.each(['presenter', 'signOff'] as const)('allows %s alone with no empty detail rows', async key => {
    const data = sample();
    data.certificateConfiguration![key] = { name: 'Robin', professionalTitle: null, affiliation: null };
    await page.setContent(html(data));
    expect(await fields('.attribution-name')).toEqual(['Robin']);
    expect(await fields('.attribution-label')).toEqual([key === 'presenter' ? 'Presented by' : 'Authorized sign-off']);
    expect(await fields('.attribution-detail')).toEqual([]);
  });

  it('escapes every display field as text including title, credits and certificate number', async () => {
    const attack = '<script>x</script><img src=x onerror="x">&' + "'";
    const c = customCertificate(attack);
    c.description = c.presentedToLabel = c.hostingInstitution = c.preparedBy = attack;
    for (const person of [c.presenter, c.signOff]) {
      person.name = person.professionalTitle = person.affiliation = attack;
    }
    const data = sample({ certificateConfiguration: c, recipientName: attack, certificateNumber: attack });
    data.event.title = data.primaryClub.name = data.collaboratingClubs[0].name = attack;
    const source = html(data);
    const escaped = '&lt;script&gt;x&lt;/script&gt;&lt;img src=x onerror=&quot;x&quot;&gt;&amp;&#39;';
    expect(source.split(escaped).length - 1).toBe(17);
    await page.setContent(source);
    expect(await page.title()).toBe(attack);
    for (const selector of ['h1', '.recipient', '.event-title', '.description', '.institution',
      '.presented-to', '.footer bdi']) expect(await fields(selector)).toEqual([attack]);
    expect(await fields('.prepared-by')).toEqual(['Prepared by: ' + attack]);
    expect(await fields('.clubs bdi,.attribution-name,.attribution-detail')).toEqual(Array(8).fill(attack));
    expect(await page.locator('script,img,iframe,object,embed,link,form,[onerror],[onclick],[onload]').count()).toBe(0);
  });

  it('restricts active content and embeds exactly the supplied font data', async () => {
    await page.setContent(html());
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(policy!.split(';').map(s => s.trim()).filter(Boolean).sort()).toEqual([
      "default-src 'none'", "style-src 'unsafe-inline'", 'font-src data:', 'img-src data:',
      "script-src 'none'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
    ].sort());
    const [css] = await fields('style');
    expect([...css.matchAll(/url\('([^']+)'\)/g)].map(m => m[1])).toEqual(
      Object.values(fonts).map(f => 'data:font/ttf;base64,' + f.toString('base64')));
    expect(css).not.toMatch(/@import|https?:/i);
    expect(await page.locator('[src],[href],script,base,iframe,object').count()).toBe(0);
  });

  it.each(['backgroundColor', 'textColor', 'accentColor', 'borderStyle'])(
    'rejects CSS injection into %s', key => {
      const data = sample();
      Object.assign(data.certificateConfiguration!.appearance, { [key]: '#000000; background:url(https://invalid.example)' });
      expect(() => html(data)).toThrow();
    },
  );

  it('rejects other versions, missing designs, unsupported layouts and identity overrides', () => {
    for (const version of [v1, 'future']) expect(() => html(sample({ templateVersion: version }))).toThrow();
    expect(() => html(sample({ certificateConfiguration: undefined }))).toThrow();
    for (const patch of [{ layout: 'modern' }, { title: '' }, { presenter: {} },
      { recipientName: 'Imposter' }, { version: 2 }, { showEventDate: 'false' }]) {
      const data = sample();
      Object.assign(data.certificateConfiguration!, patch);
      expect(() => html(data)).toThrow();
    }
  });

  it('isolates mixed script fields and fixes the certificate number direction', async () => {
    const data = sample({ recipientName: 'ليلى أحمد Smith', certificateConfiguration: customCertificate('شهادة 2026') });
    data.event.title = 'علوم Science';
    data.primaryClub.name = 'نادي العلوم';
    await page.setContent(html(data));
    expect(await fields('.recipient[dir=auto]')).toEqual([data.recipientName]);
    expect(await fields('.clubs bdi[dir=auto]')).toEqual(['نادي العلوم', 'Arts Club']);
    for (const selector of ['.recipient', '.title', '.event-title', '.clubs bdi:first-child']) {
      expect(await page.locator(selector).evaluate(el => getComputedStyle(el).direction)).toBe('rtl');
    }
    expect(await fields('.footer bdi[dir=ltr]')).toEqual([data.certificateNumber]);
  });

  it('preserves maximum description line breaks and long labels', async () => {
    const c = maximumDesign();
    await page.setContent(html(sample({ certificateConfiguration: c })));
    expect(await fields('.title')).toEqual([c.title]);
    expect(await fields('.description')).toEqual([c.description]);
    expect(await page.locator('.description').evaluate(el => getComputedStyle(el).whiteSpace)).toBe('pre-line');
  });

  it('omits private fields from the whole source including metadata', () => {
    const data = Object.assign(sample(), {
      accountId: 'private-account', attendance: { id: 'private-attendance' },
      registrationId: 'private-registration', payment: 'private-payment', opaqueToken: 'private-token',
    });
    const source = html(data);
    expect(source).not.toContain('private-');
    expect(source).not.toContain(data.id);
  });
});
