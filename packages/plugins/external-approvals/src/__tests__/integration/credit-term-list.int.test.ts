import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection, dropTestSchema } from 'shared';
import { Counterparty, CreditTermRequestListService } from '@mivend/plugin-counterparty';

import type { RequestContext } from '@vendure/core';

import { TRUNCATE, seedCounterparty, startHarness, termInput } from './credit-term-harness';
import type { TermHarness } from './credit-term-harness';

// Real Postgres: the numbers come from one sequence under parallel filings and the list obeys the visibility scope.
const ctx = { userHasPermissions: () => true } as unknown as RequestContext;
let h: TermHarness;
let scope: { kind: string; branchId?: string };
let list: CreditTermRequestListService;

beforeAll(async () => {
    h = await startHarness('external_credit_term_list');
    list = new CreditTermRequestListService(createTestConnection(h.dataSource), {
        resolveCounterpartyScope: async () => scope,
        managerClause: () => null,
    } as never);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await h.dataSource.query(`ALTER SEQUENCE mivend_number_seq_credit_term_request RESTART WITH 1`);
    await seedCounterparty(h.dataSource, { branchId: 'b1' });
    await h.dataSource.getRepository(Counterparty).save(
        new Counterparty({
            erpId: 'cp-2',
            legalName: 'Legal 2',
            shortName: 'Short 2',
            isActive: true,
            paymentDelayDays: 7,
            branchId: 'b2',
        } as never),
    );
    h.actor.erpId = 'staff-1';
    scope = { kind: 'all' };
});

const file = (counterpartyErpId: string): Promise<unknown> =>
    h.terms.requestExtension(ctx, termInput({ counterpartyErpId }) as never);

describe('credit term request numbers and list', () => {
    it('gives parallel filings distinct digit-only numbers from one sequence', async () => {
        await Promise.all(Array.from({ length: 12 }, () => file('cp-1')));
        const rows: Array<{ number: string }> = await h.dataSource.query(
            `SELECT number FROM credit_term_request`,
        );
        const numbers = rows.map(r => r.number);
        expect(new Set(numbers).size).toBe(12);
        expect(numbers.every(n => /^100\d{7}$/.test(n))).toBe(true);
    });

    it('shows only requests of counterparties inside the visibility scope', async () => {
        await file('cp-1');
        await file('cp-2');
        scope = { kind: 'department', branchId: 'b1' };
        const page = await list.list(ctx, {});
        expect(page.items.map(i => i.counterpartyErpId)).toEqual(['cp-1']);
        expect(page.items[0].counterpartyName).toBe('Short 1');
        expect(page.totalItems).toBe(1);
        scope = { kind: 'all' };
        expect((await list.list(ctx, {})).totalItems).toBe(2);
    });

    it('filters, sorts and pages with bound parameters', async () => {
        await file('cp-1');
        await file('cp-2');
        await file('cp-2');
        const byNumber = await list.list(ctx, { filter: { number: { eq: '1000000002' } } });
        expect(byNumber.items.map(i => i.number)).toEqual(['1000000002']);
        const byName = await list.list(ctx, {
            filter: { counterpartyName: { contains: 'short 2' } },
            sort: { number: 'ASC' },
        });
        expect(byName.items.map(i => i.number)).toEqual(['1000000002', '1000000003']);
        const paged = await list.list(ctx, { take: 1, skip: 1, sort: { number: 'ASC' } });
        expect(paged.items.map(i => i.number)).toEqual(['1000000002']);
        expect(paged.totalItems).toBe(3);
    });

    it('bounds a list asked without a page size and answers a count-only request without rows', async () => {
        await Promise.all(Array.from({ length: 60 }, () => file('cp-1')));
        const unbounded = await list.list(ctx, {});
        expect(unbounded.items).toHaveLength(50);
        expect(unbounded.totalItems).toBe(60);
        const huge = await list.list(ctx, { take: 100000 });
        expect(huge.items.length).toBeLessThanOrEqual(200);
        const countOnly = await list.list(ctx, { take: 0 });
        expect(countOnly.items).toEqual([]);
        expect(countOnly.totalItems).toBe(60);
    });

    it('treats hostile filter text as a value and refuses an unknown field', async () => {
        await file('cp-1');
        const hostile = await list.list(ctx, {
            filter: { number: { contains: `'; DROP TABLE credit_term_request; --` } },
        });
        expect(hostile.items).toEqual([]);
        await expect(
            list.list(ctx, { filter: { payload: { eq: 'x' } } as never }),
        ).rejects.toThrow();
        await expect(list.list(ctx, { sort: { payload: 'ASC' } as never })).rejects.toThrow();
        expect((await list.list(ctx, {})).totalItems).toBe(1);
    });
});
