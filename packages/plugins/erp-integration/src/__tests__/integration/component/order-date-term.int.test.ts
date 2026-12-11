import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createOrderChecksWorld, resetWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';

const CODE = 'erp.order-date-in-contract-term';
let w: OrderChecksWorld;

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_order_date_term');
});
afterAll(async () => {
    await w?.close();
});
beforeEach(async () => {
    await resetWorld(w);
});

const seed = async (
    placedAt: Date,
    term: { erpId?: string; validFrom: string | null; validTo: string | null },
): Promise<string> => {
    const orderId = await w.seedOrder(
        [{ sku: 'A', productErpId: 'p-1', organizationErpId: 'org-1', quantity: 5 }],
        { placedAt },
    );
    await w.seedAssignment('p-1', 'org-1');
    await w.seedStock('p-1', 'org-1', 50);
    await w.seedContract('org-1', term);
    return orderId;
};

const codes = async (orderId: string): Promise<string[]> =>
    (await w.results(orderId)).map(r => String(r['checkCode']));

describe('erp.order-date-in-contract-term on real order data', () => {
    it('passes when the placement day is inside the term, edges included', async () => {
        const orderId = await seed(new Date(2026, 5, 15, 12), {
            validFrom: '2026-06-15',
            validTo: '2026-06-15',
        });
        expect((await w.orderChecks.run(w.ctx, orderId, 'pre-reserve')).findings).toEqual([]);
    });

    it('reports an expired contract with the order day as the business day, not the UTC day', async () => {
        const orderId = await seed(new Date(2026, 5, 16, 0, 30), {
            validFrom: '2026-01-01',
            validTo: '2026-06-15',
        });

        await w.orderChecks.run(w.ctx, orderId, 'pre-reserve');

        expect(await codes(orderId)).toEqual([CODE]);
        expect((await w.results(orderId))[0]['facts']).toMatchObject({
            reason: 'order-date-outside-contract-term',
            orderDay: '2026-06-16',
            contracts: [{ validTo: '2026-06-15', status: 'expired' }],
        });
    });

    it('reports an upcoming contract and ignores a contract without a term', async () => {
        const upcoming = await seed(new Date(2026, 5, 15, 12), {
            validFrom: '2026-07-01',
            validTo: '2026-12-31',
        });
        await w.orderChecks.run(w.ctx, upcoming, 'on-edit');
        expect(await codes(upcoming)).toEqual([CODE]);

        await resetWorld(w);
        const noTerm = await seed(new Date(2026, 5, 15, 12), { validFrom: null, validTo: null });
        await w.orderChecks.run(w.ctx, noTerm, 'on-edit');
        expect(await codes(noTerm)).toEqual([]);
    });

    it('judges the fallback contract alone: the one with the later end date, not any valid one', async () => {
        const orderId = await seed(new Date(2026, 5, 15, 12), {
            erpId: 'c-valid',
            validFrom: '2026-01-01',
            validTo: '2026-06-30',
        });
        await w.seedContract('org-1', {
            erpId: 'c-later',
            validFrom: '2026-07-01',
            validTo: '2026-12-31',
        });

        await w.orderChecks.run(w.ctx, orderId, 'on-edit');

        expect(await codes(orderId)).toEqual([CODE]);
        expect((await w.results(orderId))[0]['facts']).toMatchObject({
            contracts: [{ erpId: 'c-later', status: 'upcoming' }],
        });
    });

    it('warns by default, so the order is not held; the policy can hold it and be reset', async () => {
        const orderId = await seed(new Date(2026, 5, 15, 12), {
            validFrom: '2025-01-01',
            validTo: '2025-12-31',
        });

        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
        expect(await codes(orderId)).toEqual([CODE]);

        for (const stage of ['pre-reserve', 'pre-send-to-erp']) {
            await w.policies.update(w.ctx, {
                checkCode: CODE,
                stage,
                consequence: 'hold',
                enabled: true,
            });
        }
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(true);

        for (const stage of ['pre-reserve', 'pre-send-to-erp']) {
            await w.policies.update(w.ctx, {
                checkCode: CODE,
                stage,
                consequence: 'warn',
                enabled: false,
            });
        }
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
        expect(await codes(orderId)).toEqual([]);
    });
});
