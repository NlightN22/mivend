import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SiteLanguageRenderer } from '../../templates/site-language-renderer.service';

const ctx = {} as RequestContext;

function build(site: 'ru' | 'en', printable: 'ru' | 'en') {
    const pdf = {
        printLanguage: vi.fn(async () => printable),
        renderPdf: vi.fn(async (..._args: unknown[]) => Buffer.from('pdf')),
    };
    const renderer = new SiteLanguageRenderer(pdf as never, { resolve: async () => site } as never);
    return { renderer, pdf };
}

describe('SiteLanguageRenderer', () => {
    it('renders the language the print resolved for the site language', async () => {
        const { renderer, pdf } = build('en', 'en');
        await renderer.renderPdf(ctx, 'rebate-agreement-annex', { a: 'b' });
        expect(pdf.printLanguage).toHaveBeenCalledWith(ctx, 'rebate-agreement-annex', 'en');
        expect(pdf.renderPdf).toHaveBeenCalledWith(ctx, 'rebate-agreement-annex', { a: 'b' }, 'en');
    });

    it('prints ISO dates as DD.MM.YYYY when the resolved body is Russian', async () => {
        const { renderer, pdf } = build('ru', 'ru');
        await renderer.renderPdf(ctx, 'rebate-accrual-report', { dataDate: '2027-02-01' });
        expect(pdf.renderPdf.mock.calls[0][2]).toEqual({ dataDate: '01.02.2027' });
    });

    it('renders ru when the English body is not approved', async () => {
        const { renderer, pdf } = build('en', 'ru');
        await renderer.renderPdf(ctx, 'special-terms-commitment-form', {});
        expect(pdf.renderPdf.mock.calls[0][3]).toBe('ru');
    });
});
