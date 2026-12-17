import { CertificatePdfService } from '../src/modules/events/certificate-pdf.service';
import { CertificateChromiumRendererService } from '../src/modules/events/certificate-chromium-renderer.service';
import { inspectPdf, breakFont, unavailable } from './helpers/certificate-pdf';
import { inspectChromiumPdf, breakChromiumFont } from './helpers/chromium-certificate-pdf';
import { customCertificate } from './helpers/custom-certificate';
import { sample, v1, v2 } from './helpers/certificate-rendering-samples';

jest.setTimeout(60000);

describe('Versioned certificate dispatch', () => {
  const chromium = new CertificateChromiumRendererService();
  const service = new CertificatePdfService(chromium);
  afterEach(() => { jest.restoreAllMocks(); });
  afterAll(async () => { await chromium.onModuleDestroy(); });

  it('keeps historical PDFKit output independent of current design and Chromium', async () => {
    const spy = jest.spyOn(chromium, 'render');
    const legacy = sample({ templateVersion: v1, certificateConfiguration: undefined });
    const original = inspectPdf(await service.render(legacy)).text;
    expect(original).toContain('Certificate of Participation');
    expect(original).toContain(legacy.recipientName);
    expect(inspectPdf(await service.render({ ...legacy, certificateConfiguration: customCertificate() })).text)
      .toBe(original);
    expect(spy).not.toHaveBeenCalled();
  });

  it('dispatches v2 snapshot data to Chromium while v1 remains independently downloadable', async () => {
    const spy = jest.spyOn(chromium, 'render');
    const design = customCertificate('Preserved workshop design');
    const snapshot = structuredClone(sample({ certificateConfiguration: design }));
    design.title = 'Live replacement';
    const [modern, historical] = await Promise.all([
      service.render(snapshot), service.render(sample({ templateVersion: v1, certificateConfiguration: undefined })),
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(snapshot);
    const { text } = await inspectChromiumPdf(modern);
    expect(text).toContain('Preserved workshop design');
    expect(text).not.toContain(design.title);
    expect(inspectPdf(historical).text).not.toContain('Preserved workshop design');
  });

  it('rejects unknown versions consistently without launching Chromium', async () => {
    const spy = jest.spyOn(chromium, 'render');
    expect(await service.isDocumentAvailable('unknown')).toBe(false);
    await expect(service.assertDocumentAvailable('unknown')).rejects.toMatchObject({ response: unavailable });
    await expect(service.render(sample({ templateVersion: 'unknown' }))).rejects.toMatchObject({ response: unavailable });
    expect(spy).not.toHaveBeenCalled();
  });

  it('keeps v2 readiness independent of a PDFKit outage', async () => {
    breakFont(service, 'missing');
    const available = jest.spyOn(chromium, 'isTemplateAvailable').mockResolvedValue(true);
    const assert = jest.spyOn(chromium, 'assertTemplateAvailable').mockResolvedValue(undefined);
    expect(await service.isDocumentAvailable(v1)).toBe(false);
    await expect(service.assertDocumentAvailable(v1)).rejects.toMatchObject({ response: unavailable });
    await expect(service.render(sample({ templateVersion: v1 }))).rejects.toMatchObject({ response: unavailable });
    expect(await service.isDocumentAvailable(v2)).toBe(true);
    await service.assertDocumentAvailable(v2);
    expect(available.mock.calls).toEqual([[v2]]);
    expect(assert.mock.calls).toEqual([[v2]]);
  });

  it('does not downgrade a customized certificate during Chromium failure', async () => {
    breakChromiumFont(chromium, 'missing');
    expect(await service.isDocumentAvailable(v1)).toBe(true);
    await service.assertDocumentAvailable(v1);
    expect(await service.isDocumentAvailable(v2)).toBe(false);
    await expect(service.assertDocumentAvailable(v2)).rejects.toMatchObject({ response: unavailable });
    await expect(service.render(sample())).rejects.toMatchObject({ response: unavailable });
  });

  it.each(['absent', 'malformed'])('rejects %s v2 configuration without a default fallback', async kind => {
    const data = sample();
    if (kind === 'absent') delete data.certificateConfiguration;
    else data.certificateConfiguration!.title = '';
    await expect(service.render(data)).rejects.toMatchObject({ response: unavailable });
  });
});
