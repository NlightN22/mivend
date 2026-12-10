import { describe, expect, it } from 'vitest';
import type { Finding } from '@mivend/plugin-checks';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import type { ContractTerm, OrderCheckData } from '../../order-checks/order-check-data';
import { evaluateOrderDateInContractTerm } from '../../order-checks/order-date-in-contract-term.check';

const subject = (organizationErpId: string | null = 'org-1'): OrderCheckSubject => ({
    orderId: '1',
    orderCode: 'ORD-1',
    customerId: '1',
    branchId: null,
    buyerCounterpartyId: 'cp-1',
    warehouseErpId: 'wh-1',
    totalWithTax: 1000,
    paidAmountMinor: null,
    lines: [
        {
            lineId: 'l-1',
            productVariantId: 'v-1',
            sku: 'A',
            productErpId: 'p-1',
            organizationErpId,
            quantity: 1,
        },
    ],
});

const term = (over: Partial<ContractTerm> = {}): ContractTerm => ({
    erpId: 'c-1',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
    isActive: true,
    ...over,
});

const data = (terms: ContractTerm[], orderDay = '2026-06-15'): OrderCheckData => ({
    storageOrganizations: new Map([['p-1', ['org-1']]]),
    contractOrganizations: new Set(terms.length ? ['org-1'] : []),
    contractTerms: new Map(terms.length ? [['org-1', terms]] : []),
    orderDay,
    stockByProduct: new Map(),
    organizationNames: new Map([['org-1', 'Organization One']]),
    storageUnitRatios: new Map(),
    organizationControlsStock: new Map(),
    organizationStockIgnoredGlobally: false,
});

const run = (terms: ContractTerm[], orderDay?: string, s = subject()): Finding[] =>
    evaluateOrderDateInContractTerm(s, data(terms, orderDay));

describe('erp.order-date-in-contract-term', () => {
    it('passes inside the term and on both inclusive edge days', () => {
        expect(run([term()])).toEqual([]);
        expect(run([term()], '2026-01-01')).toEqual([]);
        expect(run([term()], '2026-12-31')).toEqual([]);
    });

    it('flags the day before the term starts as upcoming', () => {
        const [f] = run([term()], '2025-12-31');
        expect(f).toMatchObject({
            severity: 'warning',
            lineRef: 'l-1',
            messageKey: 'erp.order-date-in-contract-term.outside',
            facts: {
                reason: 'order-date-outside-contract-term',
                orderDay: '2025-12-31',
                organization: { id: 'org-1', name: 'Organization One' },
                contracts: [{ erpId: 'c-1', status: 'upcoming' }],
            },
        });
    });

    it('flags the day after the term ends as expired', () => {
        const [f] = run([term()], '2027-01-01');
        expect(f.facts).toMatchObject({ contracts: [{ status: 'expired' }] });
    });

    it('never triggers for a contract without a term', () => {
        expect(run([term({ validFrom: null, validTo: null })], '2030-01-01')).toEqual([]);
        expect(run([term({ validTo: null })], '2030-01-01')).toEqual([]);
    });

    it('leaves a terminated contract and a missing contract to the neighbour check', () => {
        expect(run([term({ isActive: false })], '2030-01-01')).toEqual([]);
        expect(run([], '2030-01-01')).toEqual([]);
    });

    it('passes when any contract with the organization covers the date or has no term', () => {
        const expired = term({ erpId: 'c-old', validTo: '2025-12-31', validFrom: '2025-01-01' });
        expect(run([expired, term()])).toEqual([]);
        expect(run([expired, term({ validFrom: null, validTo: null })])).toEqual([]);
        expect(run([expired])).toHaveLength(1);
    });

    it('does not judge a line with an unknown organization', () => {
        expect(run([term()], '2030-01-01', subject(null))).toEqual([]);
    });
});
