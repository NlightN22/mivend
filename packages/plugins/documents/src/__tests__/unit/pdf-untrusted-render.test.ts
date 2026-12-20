import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PdfBrowserService } from '../../pdf/pdf-browser.service';

let server: Server;
let port = 0;
let hits: string[] = [];
const browser = new PdfBrowserService();

beforeAll(async () => {
    server = createServer((req, res) => {
        hits.push(req.url ?? '');
        res.writeHead(200, { 'content-type': 'image/gif' }).end();
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
}, 30_000);

afterAll(async () => {
    await browser.onModuleDestroy();
    await new Promise(resolve => server.close(resolve));
}, 30_000);

beforeEach(() => {
    hits = [];
});

const probe = (): string => `http://127.0.0.1:${port}`;

describe('renderUntrustedPdf with a real browser', () => {
    it('is observable: the trusted render does reach a local address', async () => {
        await browser.renderPdf(`<p>x</p><img src="${probe()}/trusted">`);
        expect(hits).toContain('/trusted');
    }, 60_000);

    it.each([
        ['img src', () => `<img src="${probe()}/img">`],
        ['style import', () => `<style>@import url("${probe()}/css");</style><p>x</p>`],
        ['style url', () => `<p style="background:url(${probe()}/bg)">x</p>`],
        [
            'meta refresh',
            () => `<meta http-equiv="refresh" content="0;url=${probe()}/meta"><p>x</p>`,
        ],
        ['slash onerror', () => `<img/onerror="new Image().src='${probe()}/js'" src=x>`],
        ['svg onload', () => `<svg/onload="fetch('${probe()}/svg')"></svg>`],
        ['file url', () => `<img src="file:///etc/hostname">`],
    ])(
        'makes no request for %s',
        async (_name, html) => {
            const pdf = await browser.renderUntrustedPdf(html());
            expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(hits).toEqual([]);
        },
        60_000,
    );

    it('keeps the document when it asks to navigate away', async () => {
        const html =
            `<meta http-equiv="refresh" content="0;url=${probe()}/meta">` +
            '<p>one</p><p style="page-break-before:always">two</p>';
        for (let attempt = 0; attempt < 5; attempt++) {
            const pdf = await browser.renderUntrustedPdf(html);
            expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(2);
        }
        expect(hits).toEqual([]);
    }, 60_000);

    it('still renders text and a data: image', async () => {
        const html = '<p>hello</p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">';
        const pdf = await browser.renderUntrustedPdf(html);
        expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    }, 60_000);
});
