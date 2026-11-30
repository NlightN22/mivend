import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderDataChecksRegistrar } from '@mivend/plugin-acquiring';
import { FreightTradingPointRegistrar } from '@mivend/plugin-freight-shipping';
import { OrderExportDataRegistrar } from '@mivend/plugin-reservation';

import { createOrderChecksWorld, resetWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';
import { Consequence } from '@mivend/plugin-checks';

// Real Postgres and the real order subject, run through runChecks: proves the stage defaults of the
// order data controls (#241): warn at checkout, hold at pre-reserve, so the automatic reserve waits.
let w: OrderChecksWorld;

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_order_data_checks');
    new OrderDataChecksRegistrar(
        w.registry,
        w.connection,
        { getForCustomer: async () => ({ id: '77' }) } as never,
        { resolveOrderContract: async () => null } as never,
    ).onModuleInit();
    new OrderExportDataRegistrar(w.registry).onModuleInit();
    new FreightTradingPointRegistrar(w.registry, w.connection, {} as never).onModuleInit();
});
afterAll(async () => {
    await w?.close();
});
beforeEach(async () => {
    await resetWorld(w);
});

const codes = (findings: Array<{ checkCode: string }>): string[] =>
    findings.map(f => f.checkCode).sort();

describe('order data controls through runChecks on a real order', () => {
    it('an order without a contract and a line without an organization holds the automatic reserve and only warns at checkout', async () => {
        const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 1 }]);

        const checkout = await w.orderChecks.run(w.ctx, orderId, 'checkout');
        expect(codes(checkout.findings)).toEqual(
            expect.arrayContaining([
                'order.contract-unresolved',
                'order.line-without-organization',
            ]),
        );
        expect(checkout.strongestConsequence).toBe('warn');

        const reserve = await w.orderChecks.run(w.ctx, orderId, 'pre-reserve');
        expect(codes(reserve.findings)).toEqual(
            expect.arrayContaining([
                'order.contract-unresolved',
                'order.line-without-organization',
            ]),
        );
        expect(reserve.strongestConsequence).toBe('hold');

        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(true);
    });

    it('the freight control starts as warn at checkout and hold at pre-reserve', async () => {
        const policy = (stage: string): Promise<{ consequence: Consequence; enabled: boolean }> =>
            w.policies.resolve(w.ctx, 'delivery.freight-trading-point', stage, null);
        expect((await policy('checkout')).consequence).toBe('warn');
        expect((await policy('pre-reserve')).consequence).toBe('hold');
        expect((await policy('on-edit')).consequence).toBe('warn');
    });

    it('the policy list shows a stored weak row of a hard control as it runs', async () => {
        const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 1 }]);
        await w.orderChecks.isHeld(w.ctx, orderId);
        await w.dataSource.query(
            `UPDATE check_policy SET consequence = 'warn', enabled = false WHERE "checkCode" = 'order.contract-unresolved' AND stage = 'pre-reserve'`,
        );
        const rows = await w.policies.list(w.ctx, 'order');
        const row = rows.find(
            r => r.checkCode === 'order.contract-unresolved' && r.stage === 'pre-reserve',
        );
        expect(row).toMatchObject({ consequence: 'hold', enabled: true });
    });

    it('a hard control cannot be loosened to warn at pre-reserve, the order stays held', async () => {
        const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 1 }]);
        await expect(
            w.policies.update(w.ctx, {
                checkCode: 'order.contract-unresolved',
                stage: 'pre-reserve',
                consequence: 'warn',
                enabled: true,
            }),
        ).rejects.toThrow(/hard control/);
        await expect(
            w.policies.update(w.ctx, {
                checkCode: 'erp.export-data-missing',
                stage: 'pre-reserve',
                consequence: 'hold',
                enabled: false,
            }),
        ).rejects.toThrow(/hard control/);
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(true);
    });
});
