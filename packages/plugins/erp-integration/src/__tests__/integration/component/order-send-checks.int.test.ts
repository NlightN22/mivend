import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OrderSendChecksRegistrar } from '@mivend/plugin-external-approvals';

import { OrderSendHoldService } from '../../../order-checks/order-send-hold.service';
import { createOrderChecksWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';

// Real registry and Postgres: an unpaid prepayment order is reserved but not sent.
let w: OrderChecksWorld;

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_order_send_checks');
    const guard = (blocks: boolean) => ({ blocksSend: async () => blocks }) as never;
    new OrderSendChecksRegistrar(
        w.registry,
        guard(false),
        guard(false),
        guard(false),
        guard(true),
    ).onModuleInit();
});
afterAll(async () => {
    await w?.close();
});

describe('send-only order checks', () => {
    it('hold the ERP send without holding the reserve', async () => {
        const orderId = await w.seedOrder([{ sku: 'A', productErpId: 'p-1', quantity: 1 }]);
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
        const holds = await new OrderSendHoldService(w.orderChecks).holds(w.ctx, orderId);
        expect([...holds.codes]).toContain('order.prepayment-unpaid');
    });
});
