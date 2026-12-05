import { describe, expect, it, vi } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';
import type { RequestContext } from '@vendure/core';

import {
    ORDER_CREDIT_APPROVAL,
    ORDER_DISCOUNT_APPROVAL,
    ORDER_PREPAYMENT_UNPAID,
    ORDER_PRICE_APPROVAL,
    OrderSendChecksRegistrar,
} from '../../order-send-checks.registrar';

function register(blocked: boolean): CheckRegistry {
    const registry = new CheckRegistry();
    const guard = { blocksSend: vi.fn().mockResolvedValue(blocked) } as never;
    new OrderSendChecksRegistrar(registry, guard, guard, guard, guard).onModuleInit();
    return registry;
}

const policy = { consequence: 'warn' as const, enabled: false };

describe('OrderSendChecksRegistrar', () => {
    it('holds by default at pre-send-to-erp and reports a finding only while the guard blocks', async () => {
        for (const blocked of [true, false]) {
            const registry = register(blocked);
            for (const check of registry.listChecks()) {
                expect(check.stages).toEqual(['pre-send-to-erp']);
                expect(check.sendOnly).toBe(true);
                expect(registry.defaultConsequence(check, 'pre-send-to-erp')).toBe('hold');
                const found = await check.evaluate(
                    { orderId: '1' },
                    {
                        ctx: {} as RequestContext,
                        stage: 'pre-send-to-erp',
                        recipient: null,
                    },
                );
                expect(found).toHaveLength(blocked ? 1 : 0);
            }
        }
    });

    it('keeps price and credit hard, lets discount and prepayment be relaxed', () => {
        const registry = register(true);
        const effective = (code: string) =>
            registry.enforceHard(registry.getCheck(code)!, 'pre-send-to-erp', policy);
        for (const code of [ORDER_PRICE_APPROVAL, ORDER_CREDIT_APPROVAL])
            expect(effective(code)).toEqual({ consequence: 'hold', enabled: true });
        for (const code of [ORDER_DISCOUNT_APPROVAL, ORDER_PREPAYMENT_UNPAID])
            expect(effective(code)).toEqual(policy);
    });
});
