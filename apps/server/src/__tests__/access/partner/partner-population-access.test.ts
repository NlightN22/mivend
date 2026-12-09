import { describe, expect, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';

const PREVIEW = `{ partnerPopulationPreview(take: 5) { counterparties partnersToCreate samples { totalItems } largest { totalItems } } }`;

describe('partner population preview', () => {
    it('answers the whole-company caller', async () => {
        const result = await admin<{ partnerPopulationPreview: { counterparties: number } }>(
            await staffToken('director'),
            PREVIEW,
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerPopulationPreview.counterparties).toBeGreaterThan(0);
    });

    it.each(['manager-a', 'head-a'] as const)(
        '%s, an editor or reader below the whole-company scope, is refused',
        async key => {
            const result = await admin(await staffToken(key), PREVIEW);
            expect(result.errors.join()).toMatch(DENIED);
        },
    );

    it('a role without EditPartners is refused', async () => {
        const result = await admin(await staffToken('operator-a'), PREVIEW);
        expect(result.errors.join()).toMatch(DENIED);
    });
});
