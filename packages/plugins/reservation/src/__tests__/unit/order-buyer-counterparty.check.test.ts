import { describe, expect, it } from 'vitest';
import { CheckRegistry } from '@mivend/plugin-checks';

import {
    ERP_BUYER_COUNTERPARTY_MISSING,
    evaluateBuyerCounterpartyMissing,
} from '../../order-buyer-counterparty.check';
import { OrderBuyerCounterpartyRegistrar } from '../../order-buyer-counterparty.registrar';

describe('evaluateBuyerCounterpartyMissing', () => {
    it('reports a customer without a counterparty', () => {
        const [finding] = evaluateBuyerCounterpartyMissing({
            customerId: '1',
            buyerCounterpartyId: null,
        });
        expect(finding.messageKey).toBe('erp.export-data-missing.customer');
    });

    it('passes a buyer with a counterparty and an order without a customer', () => {
        expect(
            evaluateBuyerCounterpartyMissing({ customerId: '1', buyerCounterpartyId: 'cp-1' }),
        ).toEqual([]);
        expect(
            evaluateBuyerCounterpartyMissing({ customerId: null, buyerCounterpartyId: null }),
        ).toEqual([]);
    });
});

describe('OrderBuyerCounterpartyRegistrar', () => {
    const registry = new CheckRegistry();
    new OrderBuyerCounterpartyRegistrar(registry).onModuleInit();
    const check = registry.getCheck(ERP_BUYER_COUNTERPARTY_MISSING)!;

    it('runs at the send stage only, holds by default and cannot be weakened', () => {
        expect(check.stages).toEqual(['pre-send-to-erp']);
        expect(registry.defaultConsequence(check, 'pre-send-to-erp')).toBe('hold');
        expect(
            registry.enforceHard(check, 'pre-send-to-erp', { consequence: 'warn', enabled: false }),
        ).toEqual({ consequence: 'hold', enabled: true });
    });
});
