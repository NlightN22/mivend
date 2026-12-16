import { describe, expect, it } from 'vitest';

import { ceilingStop, collectPages, stopReason } from '../../sweep/partner-sweeps-plan';

const limits = { maxLinks: 200, maxPartners: 60 };
const clean = { links: 3, partners: 2, activeLinkCounterparties: [], blocked: [] };

describe('stopReason', () => {
    it('lets a clean plan through', () => {
        expect(stopReason(clean, limits)).toBeNull();
    });

    it('stops on an active counterparty in the close list', () => {
        expect(stopReason({ ...clean, activeLinkCounterparties: [7] }, limits)).toMatch(
            /^active-counterparty-in-close-list: 7/,
        );
    });

    it('stops on a partner with something attached', () => {
        const blocked = [{ partnerId: 4, reasons: ['open-order', 'active-counterparty'] }];
        expect(stopReason({ ...clean, blocked }, limits)).toContain(
            '4(open-order+active-counterparty)',
        );
    });

    it.each([
        [{ links: 201 }, '--max-links'],
        [{ partners: 61 }, '--max-partners'],
    ])('stops past a ceiling %j', (over, flag) => {
        expect(stopReason({ ...clean, ...over }, limits)).toContain(flag);
        expect(ceilingStop({ links: 201, partners: 61 }, limits)).toContain('--max-links');
    });

    it('allows exactly the ceiling', () => {
        expect(ceilingStop({ links: 200, partners: 60 }, limits)).toBeNull();
    });
});

describe('collectPages', () => {
    it('follows the cursor until it is empty', async () => {
        const seen: Array<number | undefined> = [];
        const pages = await collectPages(async cursor => {
            seen.push(cursor);
            return { nextCursor: (cursor ?? 0) < 20 ? (cursor ?? 0) + 10 : null };
        });
        expect(seen).toEqual([undefined, 10, 20]);
        expect(pages).toHaveLength(3);
    });

    it('refuses a cursor that does not advance', async () => {
        await expect(collectPages(async () => ({ nextCursor: 5 }))).rejects.toThrow(
            /did not advance/,
        );
    });
});
