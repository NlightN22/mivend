import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

vi.mock('../../templates/template-engine', () => ({
    renderTemplate: (_kind: string, body: string) => body,
}));

import { DocumentTemplatePdfService } from '../../templates/document-template-pdf.service';
import { qrPayload, sha256Hex } from '../../printed/printed-qr';

const ctx = {} as RequestContext;
const IDENTITY = { uuid: '11111111-1111-4111-8111-111111111111', number: '1000000001' };
const BODY = '<html><body><p>{{documentNumber}}</p></body></html>';

function build(approved = true, source: 'default' | 'uploaded' = 'uploaded') {
    const html: string[] = [];
    const templates = {
        approvedBody: vi.fn(async () => {
            if (!approved) throw new Error('not approved');
            return { html: BODY, source };
        }),
    };
    const browser = {
        renderUntrustedPdf: vi.fn(async (h: string, _footer?: unknown) => {
            html.push(h);
            return Buffer.from('%PDF issued');
        }),
    };
    return {
        service: new DocumentTemplatePdfService(templates as never, browser as never),
        html,
        browser,
    };
}

describe('DocumentTemplatePdfService.renderIssued', () => {
    it('prints the QR of the issued document and returns what the record keeps', async () => {
        const { service, html, browser } = build();
        const issued = await service.renderIssued(ctx, 'unit-kind', {}, 'ru', IDENTITY);
        expect(issued).toMatchObject({
            language: 'ru',
            bodySha256: sha256Hex(BODY),
            bodySource: 'uploaded',
            contentSha256: sha256Hex(Buffer.from('%PDF issued')),
        });
        expect(issued.pdf.toString()).toBe('%PDF issued');
        expect(html).toHaveLength(1);
        const footer = browser.renderUntrustedPdf.mock.calls[0][1] as {
            template: string;
            marginMm: number;
        };
        expect(footer.template).toContain('data:image/svg+xml;base64,');
        expect(footer.marginMm).toBeGreaterThan(0);
        expect(html[0]).toBe(BODY);
        expect(qrPayload(IDENTITY.uuid, IDENTITY.number, issued.bodySha256)).toMatch(/^mv1:/);
    });

    it('records that the product default body printed', async () => {
        const { service } = build(true, 'default');
        const issued = await service.renderIssued(ctx, 'unit-kind', {}, 'ru', IDENTITY);
        expect(issued.bodySource).toBe('default');
    });

    it('refuses an unapproved body before the browser starts', async () => {
        const { service, browser } = build(false);
        await expect(service.renderIssued(ctx, 'unit-kind', {}, 'en', IDENTITY)).rejects.toThrow();
        expect(browser.renderUntrustedPdf).not.toHaveBeenCalled();
    });
});
