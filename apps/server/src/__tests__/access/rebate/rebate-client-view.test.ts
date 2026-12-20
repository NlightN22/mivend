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
        'rebateOpenProgramsForMe',
        `query { rebateOpenProgramsForMe { uuid scale { threshold ratePercent } } }`,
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

const ACCEPT = `mutation($u: String!) { acceptRebateProgramTerms(programUuid: $u, termsVersion: 1) { uuid } }`;

describe('rebate program acceptance by the client', () => {
    it('finds no program for a signed-out caller, which has no partner', async () => {
        const result = await shop<Record<string, unknown>>('', ACCEPT, { u: UUID });
        expect(result.errors.join()).toContain('rebate.NOT_FOUND');
    });

    it('finds no program for a customer whose partner has none', async () => {
        const token = await customerToken('customer-a');
        const result = await shop<Record<string, unknown>>(token, ACCEPT, { u: UUID });
        expect(result.errors.join()).toContain('rebate.NOT_FOUND');
    });
});

const APPLY = `mutation($u: String!) { applyForRebateProgram(programUuid: $u) }`;

describe('rebate program application by the client', () => {
    it('finds no program for a signed-out caller, which has no partner', async () => {
        const result = await shop<Record<string, unknown>>('', APPLY, { u: UUID });
        expect(result.errors.join()).toContain('rebate.NOT_FOUND');
    });

    it('finds no program for a customer whose partner has none', async () => {
        const token = await customerToken('customer-a');
        const result = await shop<Record<string, unknown>>(token, APPLY, { u: UUID });
        expect(result.errors.join()).toContain('rebate.NOT_FOUND');
    });
});

function emptyOf(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    return value === null || value === undefined ? [] : [value];
}
