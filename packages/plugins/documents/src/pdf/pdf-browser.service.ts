import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Logger } from '@vendure/core';
import puppeteer, { Browser, Page } from 'puppeteer';

import { loggerCtx } from '../constants';

export interface PdfFooter {
    template: string;
    marginMm: number;
}

const DEFAULT_IDLE_MS = 5 * 60 * 1000;
const DESTROY_DRAIN_MS = 10_000;

function readIdleMs(): number {
    const parsed = Number(process.env.PDF_BROWSER_IDLE_MS);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_IDLE_MS;
}

function isAllowedUrl(url: string): boolean {
    return url === 'about:blank' || url.startsWith('data:');
}

async function lockDown(page: Page): Promise<void> {
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', request => {
        if (isAllowedUrl(request.url())) void request.continue();
        // 'aborted' cancels a navigation; other codes replace the document with an error page.
        else void request.abort('aborted');
    });
}

// Chromium is launched lazily on the first render and closed after an idle period,
// so only processes that actually render PDFs ever hold a browser.
@Injectable()
export class PdfBrowserService implements OnModuleDestroy {
    private browserPromise: Promise<Browser> | null = null;
    private idleTimer: NodeJS.Timeout | null = null;
    private activeRenders = 0;

    async onModuleDestroy(): Promise<void> {
        this.clearIdleTimer();
        const deadline = Date.now() + DESTROY_DRAIN_MS;
        while (this.activeRenders > 0 && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        await this.closeBrowser();
    }

    async renderPdf(html: string): Promise<Buffer> {
        return this.render(html, false);
    }

    // For uploaded bodies: no scripts, and only data: URLs load, so a template cannot reach a network address or a local file.
    // An optional footer repeats on every page inside a bottom margin of its own (the QR of an issued print).
    async renderUntrustedPdf(html: string, footer?: PdfFooter): Promise<Buffer> {
        return this.render(html, true, footer);
    }

    private async render(html: string, untrusted: boolean, footer?: PdfFooter): Promise<Buffer> {
        this.clearIdleTimer();
        this.activeRenders++;
        try {
            const browser = await this.getBrowser();
            const page = await browser.newPage();
            try {
                if (untrusted) await lockDown(page);
                await page.setContent(html, { waitUntil: 'load' });
                const pdf = await page.pdf({
                    format: 'A4',
                    printBackground: true,
                    ...(footer
                        ? {
                              displayHeaderFooter: true,
                              headerTemplate: '<span></span>',
                              footerTemplate: footer.template,
                              margin: { bottom: `${footer.marginMm}mm` },
                          }
                        : {}),
                });
                return Buffer.from(pdf);
            } finally {
                await page
                    .close()
                    .catch(err =>
                        Logger.verbose(`Failed to close PDF page: ${String(err)}`, loggerCtx),
                    );
            }
        } finally {
            this.activeRenders--;
            if (this.activeRenders === 0) {
                this.armIdleTimer();
            }
        }
    }

    private async getBrowser(): Promise<Browser> {
        const current = this.browserPromise;
        if (current) {
            const browser = await current.catch(() => null);
            if (browser && !browser.connected && this.browserPromise === current) {
                this.browserPromise = null;
            }
        }
        if (!this.browserPromise) {
            const launch = puppeteer
                .launch({
                    headless: true,
                    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
                    args: ['--disable-dev-shm-usage', '--no-sandbox'],
                })
                .then(browser => {
                    browser.on('disconnected', () => {
                        if (this.browserPromise === launch) {
                            this.browserPromise = null;
                            this.clearIdleTimer();
                        }
                    });
                    Logger.verbose('Puppeteer browser launched', loggerCtx);
                    return browser;
                });
            this.browserPromise = launch;
            launch.catch(() => {
                if (this.browserPromise === launch) {
                    this.browserPromise = null;
                }
            });
        }
        return this.browserPromise;
    }

    private async closeBrowser(): Promise<void> {
        const pending = this.browserPromise;
        this.browserPromise = null;
        if (pending) {
            await (await pending.catch(() => null))?.close();
        }
    }

    private armIdleTimer(): void {
        this.clearIdleTimer();
        this.idleTimer = setTimeout(() => {
            this.idleTimer = null;
            if (this.activeRenders === 0) {
                void this.closeBrowser().catch(err =>
                    Logger.warn(`Failed to close idle browser: ${String(err)}`, loggerCtx),
                );
            }
        }, readIdleMs());
        this.idleTimer.unref();
    }

    private clearIdleTimer(): void {
        if (this.idleTimer) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }
    }
}
