import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SiteLanguageRenderer } from '../../templates/site-language-renderer.service';

const ctx = {} as RequestContext;
const IDENTITY = { uuid: 'u-1', number: '1000000001' };

function build(site: 'ru' | 'en', printable: 'ru' | 'en') {
    const pdf = {
        printLanguage: vi.fn(async () => printable),
        renderIssued: vi.fn(async (..._args: unknown[]) => ({ pdf: Buffer.from('pdf') })),
    };
    const renderer = new SiteLanguageRenderer(pdf as never, { resolve: async () => site } as never);
    return { renderer, pdf };
}

describe('SiteLanguageRenderer', () => {
    it('renders the language the print resolved for the site language', async () => {
        const { renderer, pdf } = build('en', 'en');
        await renderer.renderIssued(ctx, 'rebate-agreement-annex', { a: 'b' }, IDENTITY);
        expect(pdf.printLanguage).toHaveBeenCalledWith(ctx, 'rebate-agreement-annex', 'en');
        expect(pdf.renderIssued).toHaveBeenCalledWith(
            ctx,
            'rebate-agreement-annex',
            { a: 'b' },
            'en',
            IDENTITY,
        );
    });

    it('prints ISO dates as DD.MM.YYYY when the resolved body is Russian', async () => {
        const { renderer, pdf } = build('ru', 'ru');
        await renderer.renderIssued(
            ctx,
            'rebate-accrual-report',
            { dataDate: '2027-02-01' },
            IDENTITY,
        );
        expect(pdf.renderIssued.mock.calls[0][2]).toEqual({ dataDate: '01.02.2027' });
    });

    it('renders ru when the English body is not approved', async () => {
        const { renderer, pdf } = build('en', 'ru');
        await renderer.renderIssued(ctx, 'special-terms-commitment-form', {}, IDENTITY);
        expect(pdf.renderIssued.mock.calls[0][3]).toBe('ru');
    });
});
