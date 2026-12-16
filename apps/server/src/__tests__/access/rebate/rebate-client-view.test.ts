import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { customerToken, shop } from '../harness/actors';

const UUID = randomUUID();
const QUERIES: Array<[string, string]> = [
    [
        'rebateAgreementsForMe',
        `query { rebateAgreementsForMe { uuid assortment { target items { kind name } } } }`,
    ],
    [
        'rebateProgramsForMe',
        `query { rebateProgramsForMe { uuid assortment { target items { kind name } } } }`,
    ],
    [
        'rebateProgressForMe',
        `query($u: String!) { rebateProgressForMe(agreementUuid: $u) { ratePercent forecastTurnover forecastBonusAmount assortment { bought missing { name } } } }`,
    ],
    [
        'rebateSettlementsForMe',
        `query($u: String!) { rebateSettlementsForMe(agreementUuid: $u) { uuid } }`,
    ],
];

// A signed-out caller and a customer without a published agreement of its partner see nothing, never an error and never data.
describe('rebate client view', () => {
    it.each(QUERIES)('shows %s nothing to a signed-out caller', async (name, query) => {
        const result = await shop<Record<string, unknown>>('', query, { u: UUID });
        expect(result.errors).toEqual([]);
        expect(emptyOf(result.data?.[name])).toEqual([]);
    });

    it.each(QUERIES)(
        'shows %s nothing to a customer without published terms',
        async (name, query) => {
            const token = await customerToken('customer-a');
            const result = await shop<Record<string, unknown>>(token, query, { u: UUID });
            expect(result.errors).toEqual([]);
            expect(emptyOf(result.data?.[name])).toEqual([]);
        },
    );
});

function emptyOf(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    return value === null || value === undefined ? [] : [value];
}
