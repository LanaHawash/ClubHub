import PDFDocument from 'pdfkit';
import { chromium, type Browser } from 'playwright';
import { CertificateChromiumRendererService as Renderer } from '../src/modules/events/certificate-chromium-renderer.service';
import { unavailable } from './helpers/certificate-pdf';
import { sample, v2 } from './helpers/certificate-rendering-samples';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

let pdf: Buffer;
beforeAll(async () => {
  pdf = await new Promise<Buffer>((resolve, reject) => {
    const document = new PDFDocument();
    const chunks: Buffer[] = [];
    document.on('data', chunk => chunks.push(Buffer.from(chunk)));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.text('Renderer lifecycle fixture');
    document.end();
  });
});

function contextDouble() {
  const measure = jest.fn(async () => ({ width: 1120, height: 900 }));
  const page = {
    setContent: jest.fn(async (): Promise<void> => {}),
    emulateMedia: jest.fn(async (): Promise<void> => {}),
    waitForFunction: jest.fn(async (): Promise<void> => {}),
    measure,
    locator: () => ({ evaluate: measure }),
    pdf: jest.fn(async (): Promise<Buffer> => pdf),
  };
  return {
    page,
    route: jest.fn(async (): Promise<void> => {}),
    setDefaultTimeout: jest.fn(),
    newPage: jest.fn(async () => page),
    close: jest.fn(async (): Promise<void> => {}),
  };
}

function browserDouble() {
  let disconnected = () => {};
  const contexts: ReturnType<typeof contextDouble>[] = [];
  const newContext = jest.fn(async () => {
    const context = contextDouble();
    contexts.push(context);
    return context;
  });
  const close = jest.fn(async (): Promise<void> => {});
  const instance = {
    newContext, close,
    on(event: string, listener: () => void) {
      if (event === 'disconnected') disconnected = listener;
    },
  } as unknown as Browser;
  return { instance, contexts, newContext, close, disconnect: () => disconnected() };
}

describe('Certificate Chromium renderer recovery', () => {
  const deadline = 15_000;
  const cleanup = 2_000;
  const tick = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
  const start = (browser: ReturnType<typeof browserDouble>) =>
    jest.spyOn(chromium, 'launch').mockResolvedValue(browser.instance);
  let renderer: Renderer;
  let browser: ReturnType<typeof browserDouble>;
  let launch: ReturnType<typeof start>;
  let sequence = 0;
  const draw = () => renderer.render(sample({ id: 'request-' + ++sequence }));
  const failure = (pending: Promise<Buffer>) =>
    expect(pending).rejects.toMatchObject({ status: 500, response: unavailable });
  const busy = () => expect(draw()).rejects.toMatchObject({
    status: 503, response: { code: 'CERTIFICATE_RENDERER_BUSY' },
  });

  beforeEach(() => {
    jest.useFakeTimers();
    renderer = new Renderer();
    browser = browserDouble();
    launch = start(browser);
  });

  afterEach(async () => {
    try {
      const shutdown = renderer.onModuleDestroy();
      await tick(cleanup);
      await shutdown;
    } finally {
      jest.useRealTimers();
      jest.restoreAllMocks();
    }
  });

  async function fullCapacity() {
    const results = await Promise.all(Array.from({ length: 4 }, draw));
    for (const result of results) expect(result).toEqual(pdf);
  }

  it('shares the four slots with readiness probes and retains each slot until cleanup settles', async () => {
    const hold = deferred<void>();
    const contexts = Array.from({ length: 4 }, contextDouble);
    for (const context of contexts) {
      context.close.mockReturnValueOnce(hold.promise);
      browser.newContext.mockResolvedValueOnce(context);
    }
    const pending = Promise.all([renderer.isTemplateAvailable(v2), draw(), draw(), draw()]);
    await tick();
    try {
      for (const context of contexts) expect(context.close).toHaveBeenCalledTimes(1);
      await busy();
      expect(await renderer.isTemplateAvailable(v2)).toBe(false);
      expect(browser.newContext).toHaveBeenCalledTimes(4);
    } finally {
      hold.resolve();
    }
    expect(await pending).toEqual([true, pdf, pdf, pdf]);
    await fullCapacity();
  });

  it('closes a late context without painting or releasing a slot belonging to a newer request', async () => {
    const acquisition = deferred<ReturnType<typeof contextDouble>>();
    const late = contextDouble();
    browser.newContext.mockReturnValueOnce(acquisition.promise);
    const expired = failure(draw());
    await tick(deadline);
    await expired;
    const hold = deferred<void>();
    for (let index = 0; index < 4; index++) {
      const context = contextDouble();
      context.route.mockReturnValueOnce(hold.promise);
      browser.newContext.mockResolvedValueOnce(context);
    }
    const active = fullCapacity();
    try {
      await tick();
      acquisition.resolve(late);
      await tick();
      expect(late.close).toHaveBeenCalledTimes(1);
      expect(late.route).not.toHaveBeenCalled();
      expect(late.newPage).not.toHaveBeenCalled();
      await busy();
    } finally {
      hold.resolve();
    }
    await active;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('recovers the underlying browser resource when a failed request cannot close its context', async () => {
    const broken = contextDouble();
    broken.page.pdf.mockRejectedValueOnce(Error('private page error'));
    broken.close.mockRejectedValue(Error('private close error'));
    browser.newContext.mockResolvedValueOnce(broken);
    const replacement = browserDouble();
    launch.mockResolvedValueOnce(browser.instance).mockResolvedValue(replacement.instance);
    const rejected = failure(draw());
    await tick(cleanup);
    await rejected;
    expect(broken.close).toHaveBeenCalled();
    await fullCapacity();
    // A permanently failed close leaves a live isolated context on this browser.
    expect(browser.close).toHaveBeenCalledTimes(1);
    expect(browser.newContext).toHaveBeenCalledTimes(1);
    expect(replacement.newContext).toHaveBeenCalledTimes(4);
  });

  it.each(['page', 'fonts', 'measurement'] as const)(
    'enforces the original deadline during stalled %s work after delayed routing', async stage => {
      const context = contextDouble();
      const routing = deferred<void>();
      const stalled = deferred<never>();
      context.route.mockReturnValueOnce(routing.promise);
      const operation = stage === 'page' ? context.newPage
        : stage === 'fonts' ? context.page.waitForFunction : context.page.measure;
      operation.mockReturnValueOnce(stalled.promise);
      browser.newContext.mockResolvedValueOnce(context);
      const rejected = failure(draw());
      await tick(10_000);
      expect(context.route).toHaveBeenCalledTimes(1);
      routing.resolve();
      await tick(4_999);
      expect(operation).toHaveBeenCalledTimes(1);
      expect(context.close).not.toHaveBeenCalled();
      await tick(1);
      expect(context.close).toHaveBeenCalledTimes(1);
      await rejected;
      stalled.reject(Error('late browser rejection'));
      await tick();
      expect(context.page.pdf).not.toHaveBeenCalled();
      await fullCapacity();
      expect(jest.getTimerCount()).toBe(0);
    },
  );

  it('serves a replacement browser while the disconnected browser still has an active PDF call', async () => {
    const old = contextDouble();
    const pending = deferred<Buffer>();
    old.page.pdf.mockReturnValueOnce(pending.promise);
    browser.newContext.mockResolvedValueOnce(old);
    const replacement = browserDouble();
    launch.mockResolvedValueOnce(browser.instance).mockResolvedValue(replacement.instance);
    const failed = failure(draw());
    await tick();
    expect(old.page.pdf).toHaveBeenCalledTimes(1);
    browser.disconnect();
    await expect(draw()).resolves.toEqual(pdf);
    expect(replacement.newContext).toHaveBeenCalledTimes(1);
    pending.reject(Error('target closed'));
    await failed;
    expect(old.close).toHaveBeenCalledTimes(1);
    browser.disconnect(); // A stale event must not evict the replacement.
    await fullCapacity();
    expect(launch).toHaveBeenCalledTimes(2);
    expect(replacement.newContext).toHaveBeenCalledTimes(5);
  });

  it('recovers all slots after repeated waves of acquisition and font failures', async () => {
    for (let wave = 0; wave < 3; wave++) {
      const gate = deferred<never>();
      const acquired = [contextDouble(), contextDouble()];
      for (const context of acquired) {
        context.page.waitForFunction.mockReturnValueOnce(gate.promise);
        browser.newContext.mockResolvedValueOnce(context).mockReturnValueOnce(gate.promise);
      }
      const failures = Promise.all(Array.from({ length: 4 }, () => failure(draw())));
      await tick();
      for (const context of acquired) expect(context.page.waitForFunction).toHaveBeenCalledTimes(1);
      await busy();
      gate.reject(Error('private transient fault'));
      await failures;
      for (const context of acquired) expect(context.close).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    }
    await fullCapacity();
    expect(browser.newContext).toHaveBeenCalledTimes(16);
  });

  it('evicts a timed-out launch and retires its late browser without disturbing the replacement', async () => {
    const pending = deferred<Browser>();
    const replacement = browserDouble();
    launch.mockReturnValueOnce(pending.promise).mockResolvedValue(replacement.instance);
    const expired = failure(draw());
    await tick(deadline);
    await expired;
    const recovery = Promise.allSettled([draw()]);
    await tick();
    const launchesBeforeLateArrival = launch.mock.calls.length;
    pending.resolve(browser.instance);
    await tick(cleanup);
    expect(await recovery).toEqual([{ status: 'fulfilled', value: pdf }]);
    expect(launchesBeforeLateArrival).toBe(2);
    expect(browser.newContext).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalledTimes(1);
    await fullCapacity();
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it('does not orphan a queued launch when destruction starts in the same turn as render', async () => {
    const pending = deferred<Browser>();
    launch.mockReturnValueOnce(pending.promise);
    const request = Promise.allSettled([draw()]);
    const shutdown = renderer.onModuleDestroy();
    await tick(cleanup);
    await shutdown;
    pending.resolve(browser.instance);
    await tick(deadline + cleanup);
    const [result] = await request;
    // Either suppress the queued launch or dispose of the late browser
    // without relying on a second lifecycle callback.
    expect(browser.close).toHaveBeenCalledTimes(launch.mock.calls.length);
    expect(browser.newContext).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'rejected', reason: { response: unavailable } });
  });

  it('bounds destruction during active context acquisition and disposes the eventual context once', async () => {
    const pending = deferred<ReturnType<typeof contextDouble>>();
    const late = contextDouble();
    const closing = deferred<void>();
    browser.newContext.mockReturnValueOnce(pending.promise);
    browser.close.mockReturnValueOnce(closing.promise);
    const failed = failure(draw());
    await tick();
    expect(browser.newContext).toHaveBeenCalledTimes(1);
    let finished = false;
    const shutdown = renderer.onModuleDestroy().then(() => { finished = true; });
    await tick(cleanup);
    expect(finished).toBe(true);
    await shutdown;
    await tick(deadline - cleanup);
    await failed;
    pending.resolve(late);
    closing.resolve();
    await tick();
    expect(late.close).toHaveBeenCalledTimes(1);
    expect(late.newPage).not.toHaveBeenCalled();
    await renderer.onModuleDestroy();
    expect(browser.close).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
