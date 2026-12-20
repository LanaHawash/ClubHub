import {
  Injectable,
  InternalServerErrorException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type {
  CertificatePdfData,
} from './certificate-pdf.service';

import {
  createDefaultCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  buildCertificateHtml,
  CUSTOM_CERTIFICATE_TEMPLATE_VERSION,
  type CertificateHtmlFonts,
} from './certificate-html-template';

/**
 * One launch and the browser produced by that launch share
 * a single identity throughout their lifetime.
 *
 * Every rendering request retains its original owner so
 * cleanup cannot accidentally retire a replacement browser.
 */
interface CertificateBrowserOwner {
  launch: Promise<Browser>;

  browser: Browser | null;

  retired: boolean;

  retirement: Promise<void> | null;

  cancellation: AbortController;
}

@Injectable()
export class CertificateChromiumRendererService
  implements OnModuleDestroy
{
  private readonly timeout = 15_000;

  private readonly cleanupTimeout = 2_000;

  private readonly maxConcurrentRenders = 4;

  private activeRenderCount = 0;

  private currentBrowser:
    CertificateBrowserOwner | null = null;

  private destroying = false;

  private shutdownPromise: Promise<void> | null =
    null;

  private unavailable(): never {
    throw new InternalServerErrorException({
      code: 'CERTIFICATE_RENDERING_UNAVAILABLE',

      message:
        'The certificate document is currently unavailable.',
    });
  }

  private loadFonts(): CertificateHtmlFonts {
    const fontDirectory = resolve(
      __dirname,
      '../../../assets/certificates/v2/fonts',
    );

    return {
      serif: readFileSync(
        resolve(
          fontDirectory,
          'InstrumentSerif-Regular.ttf',
        ),
      ),

      italic: readFileSync(
        resolve(
          fontDirectory,
          'InstrumentSerif-Italic.ttf',
        ),
      ),

      sans: readFileSync(
        resolve(
          fontDirectory,
          'HankenGrotesk.ttf',
        ),
      ),

      arabic: readFileSync(
        resolve(
          fontDirectory,
          'NotoNaskhArabic.ttf',
        ),
      ),
    };
  }

  /**
   * Guard all new work against shutdown and retirement.
   */
  private assertActiveOwner(
    owner: CertificateBrowserOwner,
  ): void {
    if (
      this.destroying ||
      owner.retired ||
      this.currentBrowser !== owner
    ) {
      this.unavailable();
    }
  }

  /**
   * Enforce an absolute deadline.
   *
   * The operation starts synchronously after the deadline
   * and cancellation checks. This prevents a deferred
   * operation from starting after shutdown has begun.
   *
   * Promise.race observes late rejection of the original
   * operation even after timeout or retirement.
   */
  private async beforeDeadline<T>(
    operation: () => Promise<T>,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<T> {
    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      throw new Error(
        'Certificate rendering deadline exceeded.',
      );
    }

    if (signal?.aborted) {
      throw new Error(
        'Certificate browser retired.',
      );
    }

    let timer:
      ReturnType<typeof setTimeout> | undefined;

    let onAbort: (() => void) | undefined;

    try {
      const timeout = new Promise<never>(
        (_, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                'Certificate rendering deadline exceeded.',
              ),
            );
          }, remaining);
        },
      );

      const participants: Promise<T>[] = [
        timeout,
      ];

      if (signal) {
        const cancellation = new Promise<never>(
          (_, reject) => {
            onAbort = () => {
              reject(
                new Error(
                  'Certificate browser retired.',
                ),
              );
            };

            signal.addEventListener(
              'abort',
              onAbort,
              { once: true },
            );
          },
        );

        participants.push(cancellation);
      }

      let pending: Promise<T>;

      try {
        pending = Promise.resolve(operation());
      } catch (error) {
        pending = Promise.reject(error);
      }

      participants.push(pending);

      return await Promise.race(participants);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }

      if (signal && onAbort) {
        signal.removeEventListener(
          'abort',
          onAbort,
        );
      }
    }
  }

  /**
   * Bound the time a caller waits for cleanup.
   *
   * The original cleanup promise remains observed so
   * delayed completion or rejection is safe.
   */
  private async waitForCleanup(
    cleanup: Promise<void>,
    deadline: number,
  ): Promise<void> {
    if (deadline <= Date.now()) {
      void cleanup.catch(() => undefined);
      return;
    }

    try {
      await this.beforeDeadline(
        () => cleanup,
        deadline,
      );
    } catch {
      // Cleanup is best effort and must remain bounded.
    }
  }

  /**
   * Detach one specific browser from the reusable cache.
   *
   * A stale owner cannot clear a newer browser.
   */
  private detachBrowser(
    owner: CertificateBrowserOwner,
  ): void {
    if (this.currentBrowser === owner) {
      this.currentBrowser = null;
    }
  }

  /**
   * Retire an owner exactly once.
   *
   * Retirement is registered before cancellation is
   * signalled, so concurrent cleanup paths share the
   * same disposal operation.
   *
   * A launch that resolves late remains owned by this
   * closure and will still have its browser closed.
   */
  private retireBrowser(
    owner: CertificateBrowserOwner,
  ): Promise<void> {
    if (owner.retirement) {
      return owner.retirement;
    }

    owner.retired = true;

    this.detachBrowser(owner);

    const retirement = owner.launch
      .then(async browser => {
        try {
          await browser.close();
        } catch {
          // The browser may already have disconnected.
        }
      })
      .catch(() => {
        // A failed launch produced no browser to close.
      });

    owner.retirement = retirement;

    owner.cancellation.abort();

    return retirement;
  }

  /**
   * Retire the browser associated with a failed context.
   *
   * Retirement always detaches the browser immediately.
   * Waiting for closure respects the supplied cleanup
   * deadline.
   */
  private async retireBrowserSafely(
    owner: CertificateBrowserOwner,
    deadline: number,
  ): Promise<void> {
    const retirement = this.retireBrowser(owner);

    await this.waitForCleanup(
      retirement,
      deadline,
    );
  }

  /**
   * Register a launch synchronously.
   *
   * There is no await between initiating chromium.launch
   * and storing its ownership record.
   */
  private acquireBrowserOwner(
    deadline: number,
  ): CertificateBrowserOwner {
    if (
      this.destroying ||
      deadline <= Date.now()
    ) {
      this.unavailable();
    }

    const current = this.currentBrowser;

    if (current && !current.retired) {
      return current;
    }

    const remaining = deadline - Date.now();

    if (remaining <= 0) {
      this.unavailable();
    }

    const launch = chromium.launch({
      headless: true,

      timeout: remaining,
    });

    const owner: CertificateBrowserOwner = {
      launch,

      browser: null,

      retired: false,

      retirement: null,

      cancellation: new AbortController(),
    };

    this.currentBrowser = owner;

    /*
     * Observe the original launch independently of any
     * individual rendering request.
     */
    void launch
      .then(browser => {
        owner.browser = browser;

        if (
          this.destroying ||
          owner.retired ||
          this.currentBrowser !== owner
        ) {
          void this.retireBrowser(owner);
          return;
        }

        browser.on('disconnected', () => {
          /*
           * A previously retired browser may emit a
           * delayed disconnect event.
           */
          if (owner.retired) {
            return;
          }

          owner.retired = true;

          this.detachBrowser(owner);

          /*
           * A disconnected browser no longer requires
           * an explicit close operation.
           */
          owner.retirement = Promise.resolve();

          owner.cancellation.abort();
        });
      })
      .catch(() => {
        /*
         * This covers launch rejection and failure to
         * initialise the browser disconnect observer.
         */
        void this.retireBrowser(owner);
      });

    return owner;
  }

  /**
   * Wait for the browser owned by this rendering request.
   *
   * Timeout immediately evicts the pending launch.
   * Late launch completion is handled by retireBrowser().
   */
  private async resolveBrowser(
    owner: CertificateBrowserOwner,
    deadline: number,
  ): Promise<Browser> {
    this.assertActiveOwner(owner);

    try {
      const browser = await this.beforeDeadline(
        () => owner.launch,

        deadline,

        owner.cancellation.signal,
      );

      this.assertActiveOwner(owner);

      return browser;
    } catch (error) {
      /*
       * Do not wait for a timed-out launch here.
       * A replacement must be available immediately.
       */
      if (!owner.retired) {
        void this.retireBrowser(owner);
      }

      throw error;
    }
  }

  /**
   * Close a context within the supplied cleanup budget.
   *
   * Failed or stalled cleanup makes its owning browser
   * unsuitable for subsequent rendering requests.
   */
  private async closeContextSafely(
    owner: CertificateBrowserOwner,
    context: BrowserContext,
  ): Promise<void> {
    const deadline =
      Date.now() + this.cleanupTimeout;

    try {
      await this.beforeDeadline(
        () => context.close(),
        deadline,
      );
    } catch {
      await this.retireBrowserSafely(
        owner,
        deadline,
      );
    }
  }

  /**
   * Acquire an isolated browser context.
   *
   * The acquisition promise is retained so a context
   * arriving after timeout or retirement is still closed.
   */
  private async createContext(
    owner: CertificateBrowserOwner,
    browser: Browser,
    deadline: number,
  ): Promise<BrowserContext> {
    this.assertActiveOwner(owner);

    if (deadline <= Date.now()) {
      this.unavailable();
    }

    const acquisition = browser.newContext({
      javaScriptEnabled: false,

      offline: true,

      serviceWorkers: 'block',

      viewport: {
        width: 1120,
        height: 900,
      },

      deviceScaleFactor: 1,
    });

    try {
      const context = await this.beforeDeadline(
        () => acquisition,

        deadline,

        owner.cancellation.signal,
      );

      this.assertActiveOwner(owner);

      return context;
    } catch (error) {
      /*
       * Acquisition may succeed after the request has
       * already failed. Cleanup belongs to its original
       * browser owner and never releases a render slot.
       */
      void acquisition
        .then(context =>
          this.closeContextSafely(
            owner,
            context,
          ),
        )
        .catch(() => undefined);

      throw error;
    }
  }

  /**
   * Execute browser work only while its original owner
   * remains active and the request deadline is valid.
   */
  private async browserOperation<T>(
    owner: CertificateBrowserOwner,
    deadline: number,
    operation: () => Promise<T>,
  ): Promise<T> {
    this.assertActiveOwner(owner);

    const result = await this.beforeDeadline(
      operation,

      deadline,

      owner.cancellation.signal,
    );

    this.assertActiveOwner(owner);

    return result;
  }

  private async preparePage(
    owner: CertificateBrowserOwner,
    context: BrowserContext,
    html: string,
    deadline: number,
  ): Promise<Page> {
    const page = await this.browserOperation(
      owner,

      deadline,

      () => context.newPage(),
    );

    await this.browserOperation(
      owner,

      deadline,

      () =>
        page.setContent(html, {
          waitUntil: 'load',

          timeout: Math.max(
            1,
            deadline - Date.now(),
          ),
        }),
    );

    await this.browserOperation(
      owner,

      deadline,

      () =>
        page.emulateMedia({
          media: 'print',
        }),
    );

    await this.browserOperation(
      owner,

      deadline,

      () =>
        page.waitForFunction(
          async () => {
            await document.fonts.ready;

            const specifications = [
              {
                font:
                  '400 24px CertificateSerif',

                text:
                  'Certificate of Participation',
              },

              {
                font:
                  'italic 400 24px CertificateItalic',

                text: 'Maya Salem',
              },

              {
                font:
                  '400 24px CertificateSans',

                text: 'ClubHub 2026',
              },

              {
                font:
                  '400 24px CertificateArabicScript',

                text:
                  '\u0644\u064A\u0644\u0649 \u0623\u062D\u0645\u062F \u0634\u0647\u0627\u062F\u0629 \u0645\u0634\u0627\u0631\u0643\u0629',
              },
            ];

            const results = await Promise.all(
              specifications.map(
                ({ font, text }) =>
                  document.fonts.load(
                    font,
                    text,
                  ),
              ),
            );

            return results.every(
              faces =>
                faces.length > 0 &&
                faces.every(
                  face =>
                    face.status === 'loaded',
                ),
            );
          },

          undefined,

          {
            timeout: Math.max(
              1,
              deadline - Date.now(),
            ),
          },
        ),
    );

    return page;
  }

  private isValidPdfOutput(
    bytes: Buffer,
  ): boolean {
    if (
      !Buffer.isBuffer(bytes) ||
      bytes.length < 100
    ) {
      return false;
    }

    const header = bytes
      .subarray(0, 16)
      .toString('ascii');

    if (!/^%PDF-\d+\.\d+/.test(header)) {
      return false;
    }

    const trailer = bytes
      .subarray(
        Math.max(0, bytes.length - 2048),
      )
      .toString('latin1');

    return (
      /startxref\s+\d+\s+%%EOF\s*$/.test(
        trailer,
      )
    );
  }

  private async measurePage(
    page: Page,
  ): Promise<{
    width: number;
    height: number;
  }> {
    const dimensions = await page
      .locator('.certificate')
      .evaluate(element => {
        const bounds =
          element.getBoundingClientRect();

        return {
          width: Math.ceil(
            Math.max(
              bounds.width,

              element.scrollWidth,
            ),
          ),

          height: Math.ceil(
            Math.max(
              bounds.height,

              element.scrollHeight,
            ),
          ),
        };
      });

    if (
      !Number.isFinite(dimensions.width) ||
      !Number.isFinite(dimensions.height) ||
      dimensions.width !== 1120 ||
      dimensions.height < 720 ||
      dimensions.height > 10000
    ) {
      this.unavailable();
    }

    return dimensions;
  }

  async render(
    certificate: CertificatePdfData,
  ): Promise<Buffer> {
    /*
     * Shutdown is permanent for this service instance.
     * Reject before allocating rendering capacity.
     */
    if (
      this.destroying ||
      certificate.templateVersion !==
        CUSTOM_CERTIFICATE_TEMPLATE_VERSION
    ) {
      this.unavailable();
    }

    if (
      this.activeRenderCount >=
      this.maxConcurrentRenders
    ) {
      throw new ServiceUnavailableException({
        code: 'CERTIFICATE_RENDERER_BUSY',

        message:
          'Certificate rendering is temporarily busy. Please try again.',
      });
    }

    this.activeRenderCount += 1;

    const deadline =
      Date.now() + this.timeout;

    let owner:
      CertificateBrowserOwner | null = null;

    let context: BrowserContext | null = null;

    try {
      const fonts = this.loadFonts();

      const html = buildCertificateHtml(
        certificate,
        fonts,
      );

      /*
       * Acquire ownership synchronously before the first
       * await so destruction can always see the launch.
       */
      const activeOwner =
        this.acquireBrowserOwner(deadline);

      owner = activeOwner;

      const browser = await this.resolveBrowser(
        activeOwner,

        deadline,
      );

      context = await this.createContext(
        activeOwner,

        browser,

        deadline,
      );

      const activeContext = context;

      await this.browserOperation(
        activeOwner,

        deadline,

        () =>
          activeContext.route(
            '**/*',

            route => route.abort(),
          ),
      );

      this.assertActiveOwner(activeOwner);

      activeContext.setDefaultTimeout(
        this.timeout,
      );

      const page = await this.preparePage(
        activeOwner,

        activeContext,

        html,

        deadline,
      );

      const dimensions =
        await this.browserOperation(
          activeOwner,

          deadline,

          () => this.measurePage(page),
        );

      const pdf = await this.browserOperation(
        activeOwner,

        deadline,

        () =>
          page.pdf({
            width: `${dimensions.width}px`,

            height:
              `${dimensions.height + 2}px`,

            printBackground: true,

            displayHeaderFooter: false,

            preferCSSPageSize: false,

            scale: 1,

            margin: {
              top: '0px',
              bottom: '0px',
              left: '0px',
              right: '0px',
            },
          }),
      );

      if (!this.isValidPdfOutput(pdf)) {
        return this.unavailable();
      }

      return pdf;
    } catch {
      return this.unavailable();
    } finally {
      try {
        if (owner && context) {
          await this.closeContextSafely(
            owner,

            context,
          );
        }
      } finally {
        /*
         * This is the only location that releases a
         * rendering slot. Late callbacks and browser
         * retirement never modify the counter.
         */
        this.activeRenderCount -= 1;
      }
    }
  }

  private createReadinessProbe(): CertificatePdfData {
    return {
      id: 'certificate-rendering-probe',

      certificateNumber:
        'CH-READINESS-PROBE',

      recipientName:
        'Test Student \u0639\u0645\u0631',

      participationType: 'ATTENDEE',

      event: {
        title:
          'Certificate Rendering Probe',

        startsAt:
          '2026-01-01T09:00:00.000Z',

        endsAt:
          '2026-01-01T10:00:00.000Z',

        startDate: null,

        endDate: null,
      },

      primaryClub: {
        id: 'readiness-probe-club',

        name: 'Test Club',
      },

      collaboratingClubs: [],

      issuedAt:
        '2026-01-01T12:00:00.000Z',

      templateVersion:
        CUSTOM_CERTIFICATE_TEMPLATE_VERSION,

      certificateConfiguration:
        createDefaultCertificateConfiguration(),
    };
  }

  async isTemplateAvailable(
    templateVersion: string,
  ): Promise<boolean> {
    if (
      this.destroying ||
      templateVersion !==
        CUSTOM_CERTIFICATE_TEMPLATE_VERSION
    ) {
      return false;
    }

    try {
      const pdf = await this.render(
        this.createReadinessProbe(),
      );

      return this.isValidPdfOutput(pdf);
    } catch {
      return false;
    }
  }

  async assertTemplateAvailable(
    templateVersion: string,
  ): Promise<void> {
    const available =
      await this.isTemplateAvailable(
        templateVersion,
      );

    if (!available) {
      this.unavailable();
    }
  }

  /**
   * Shutdown is idempotent and permanent.
   *
   * Mark the service as destroying before inspecting the
   * browser cache. New requests and pending continuations
   * are prevented from acquiring browser resources.
   */
  onModuleDestroy(): Promise<void> {
    if (this.shutdownPromise) {
      return this.shutdownPromise;
    }

    this.destroying = true;

    const owner = this.currentBrowser;

    if (!owner) {
      this.shutdownPromise = Promise.resolve();

      return this.shutdownPromise;
    }

    const deadline =
      Date.now() + this.cleanupTimeout;

    const retirement =
      this.retireBrowser(owner);

    this.shutdownPromise =
      this.waitForCleanup(
        retirement,

        deadline,
      );

    return this.shutdownPromise;
  }
}