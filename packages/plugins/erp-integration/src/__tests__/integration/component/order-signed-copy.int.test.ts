import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createOrderChecksWorld, resetWorld } from './order-checks.harness';
import type { OrderChecksWorld } from './order-checks.harness';

let w: OrderChecksWorld;

beforeAll(async () => {
    w = await createOrderChecksWorld('erp_order_signed_copy');
});
afterAll(async () => {
    await w?.close();
});
beforeEach(async () => {
    await resetWorld(w);
    w.signedCopy.verified = true;
});

const seed = async (): Promise<string> => {
    const orderId = await w.seedOrder([
        { sku: 'A', productErpId: 'p-1', organizationErpId: 'org-1', quantity: 5 },
    ]);
    await w.seedAssignment('p-1', 'org-1');
    await w.seedStock('p-1', 'org-1', 50);
    await w.seedContract('org-1');
    return orderId;
};

const codes = async (orderId: string): Promise<string[]> =>
    (await w.orderChecks.run(w.ctx, orderId, 'pre-reserve')).findings.map(f => String(f.checkCode));

describe('contract.signed-copy-required on real order data', () => {
    it('does nothing until the policy is turned on, even for a contract without a signed copy', async () => {
        const orderId = await seed();
        w.signedCopy.verified = false;

        expect(await codes(orderId)).not.toContain('contract.signed-copy-required');
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
    });

    it('holds the order once the policy is on, and releases it when the copy is confirmed', async () => {
        const orderId = await seed();
        w.signedCopy.verified = false;
        await w.policies.update(w.ctx, {
            checkCode: 'contract.signed-copy-required',
            stage: 'pre-reserve',
            consequence: 'hold',
            enabled: true,
        });

        expect(await codes(orderId)).toContain('contract.signed-copy-required');
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(true);

        w.signedCopy.verified = true;
        expect(await codes(orderId)).not.toContain('contract.signed-copy-required');
        expect(await w.orderChecks.isHeld(w.ctx, orderId)).toBe(false);
    });
});
