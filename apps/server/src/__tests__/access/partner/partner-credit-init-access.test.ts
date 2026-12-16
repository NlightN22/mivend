import { describe, expect, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';

const RECOMPUTE = `mutation($d: Boolean!) { recomputePartnerCredit(dryRun: $d) { dryRun scanned changed hasMore changes { partnerId } } }`;
const INIT = `mutation($d: Boolean!) { initPartnerCredit(dryRun: $d) { dryRun scanned partnersToSet leftNull hasMore sample { partnerId } } }`;

// A dry run only: the real run is a one-time operation of the owner.
describe('initial partner credit figures', () => {
    it.each(['head-a', 'manager-a', 'operator-a'] as const)('%s is refused', async key => {
        const result = await admin(await staffToken(key), INIT, { d: true });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the general director gets the dry-run counts', async () => {
        const result = await admin<{ initPartnerCredit: { dryRun: boolean; scanned: number } }>(
            await staffToken('director'),
            INIT,
            { d: true },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.initPartnerCredit.dryRun).toBe(true);
    });
});

describe('recompute of the initial credit figures', () => {
    it.each(['head-a', 'manager-a', 'operator-a'] as const)('%s is refused', async key => {
        const result = await admin(await staffToken(key), RECOMPUTE, { d: true });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the general director gets the dry-run counts', async () => {
        const result = await admin<{ recomputePartnerCredit: { dryRun: boolean } }>(
            await staffToken('director'),
            RECOMPUTE,
            { d: true },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.recomputePartnerCredit.dryRun).toBe(true);
    });
});

const CLOSE_INACTIVE = `mutation($d: Boolean!) { closeInactiveCounterpartyLinks(dryRun: $d) { dryRun scanned closed hasMore nextAfterCounterpartyId sample { counterpartyId } } }`;

describe('closing the links of inactive counterparties', () => {
    it.each(['head-a', 'manager-a', 'operator-a'] as const)('%s is refused', async key => {
        const result = await admin(await staffToken(key), CLOSE_INACTIVE, { d: true });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the general director gets the dry-run counts', async () => {
        const result = await admin<{ closeInactiveCounterpartyLinks: { dryRun: boolean } }>(
            await staffToken('director'),
            CLOSE_INACTIVE,
            { d: true },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.closeInactiveCounterpartyLinks.dryRun).toBe(true);
    });
});

const SWEEP_EMPTY = `mutation($d: Boolean!) { sweepEmptyPartners(dryRun: $d) { dryRun scanned deactivated tasks hasMore nextAfterPartnerId partners { partnerId decision } } }`;

describe('the pass over partners without an open counterparty', () => {
    it.each(['head-a', 'manager-a', 'operator-a'] as const)('%s is refused', async key => {
        const result = await admin(await staffToken(key), SWEEP_EMPTY, { d: true });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the general director gets the dry-run decisions', async () => {
        const result = await admin<{ sweepEmptyPartners: { dryRun: boolean } }>(
            await staffToken('director'),
            SWEEP_EMPTY,
            { d: true },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.sweepEmptyPartners.dryRun).toBe(true);
    });
});
