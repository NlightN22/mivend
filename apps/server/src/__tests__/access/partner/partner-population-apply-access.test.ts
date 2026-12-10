import { describe, expect, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';

const APPLY = `mutation($c: Int!) { applyPartnerPopulation(groupErpId: "access-group", maxComponents: 1, confirmPartners: $c) { written } }`;
const ROLLBACK = `mutation { rollbackPartnerPopulation(maxPartners: 1) { rolledBack } }`;

// Never writes: the director case uses a confirmation that cannot match the preview.
describe('partner population apply and rollback', () => {
    it.each(['manager-a', 'head-a', 'operator-a'] as const)(
        '%s, below ManagePartnerStructure, is refused both mutations',
        async who => {
            const token = await staffToken(who);
            for (const [query, variables] of [
                [APPLY, { c: 1 }],
                [ROLLBACK, {}],
            ] as const) {
                const result = await admin(token, query, variables);
                expect(result.errors.join()).toMatch(DENIED);
            }
        },
    );

    it('the general director is refused a confirmation that differs from the preview', async () => {
        const result = await admin(await staffToken('director'), APPLY, { c: -1 });
        expect(result.errors.join()).toMatch(/changed since the preview|nothing to populate/i);
    });
});
