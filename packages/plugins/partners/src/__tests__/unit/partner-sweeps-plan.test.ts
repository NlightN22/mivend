import { describe, expect, it } from 'vitest';

import {
    ceilingStop,
    collectPages,
    heldSummary,
    stopReason,
    sweepExitCode,
} from '../../sweep/partner-sweeps-plan';

const limits = { maxLinks: 200, maxPartners: 60 };
const clean = { links: 3, partners: 2, activeLinkCounterparties: [] };
const held = {
    partnerId: 4,
    partnerNumber: '10000004',
    counterpartyIds: [9],
    reasons: ['open-order'],
};

describe('stopReason', () => {
    it('lets a clean plan through', () => {
        expect(stopReason(clean, limits)).toBeNull();
    });

    it('stops on an active counterparty in the close list', () => {
        expect(stopReason({ ...clean, activeLinkCounterparties: [7] }, limits)).toMatch(
            /^active-counterparty-in-close-list: 7/,
        );
    });

    it.each([
        [{ links: 201 }, '--max-links'],
        [{ partners: 61 }, '--max-partners'],
    ])('stops past a ceiling %j', (over, flag) => {
        expect(stopReason({ ...clean, ...over }, limits)).toContain(flag);
    });

    it('allows exactly the ceiling', () => {
        expect(ceilingStop({ links: 200, partners: 60 }, limits)).toBeNull();
    });
});

describe('sweepExitCode', () => {
    it('is 0 for a clean run, 3 for a stop or any held partner', () => {
        expect(sweepExitCode({ stopped: false, held: [] })).toBe(0);
        expect(sweepExitCode({ stopped: 'ceiling', held: [] })).toBe(3);
        expect(sweepExitCode({ stopped: false, held: [held] })).toBe(3);
    });

    it('says plainly that nothing was written for held partners', () => {
        expect(heldSummary([held])).toBe(
            '1 partner(s) held, nothing written for them: 10000004(open-order)',
        );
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
