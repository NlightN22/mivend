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

const data = (
    terms: ContractTerm[],
    orderDay = '2026-06-15',
    orderContractErpId: string | null = null,
): OrderCheckData => ({
    storageOrganizations: new Map([['p-1', ['org-1']]]),
    contractOrganizations: new Set(terms.length ? ['org-1'] : []),
    contractTerms: new Map(terms.length ? [['org-1', terms]] : []),
    orderDay,
    orderContractErpId,
    orderContractSignedCopyVerified: null,
    stockByProduct: new Map(),
    organizationNames: new Map([['org-1', 'Organization One']]),
    storageUnitRatios: new Map(),
    organizationControlsStock: new Map(),
    organizationStockIgnoredGlobally: false,
});

const run = (
    terms: ContractTerm[],
    orderDay?: string,
    s = subject(),
    selected: string | null = null,
): Finding[] => evaluateOrderDateInContractTerm(s, data(terms, orderDay, selected));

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

    describe('selected contract first', () => {
        const expired = term({ erpId: 'c-old', validFrom: '2025-01-01', validTo: '2025-12-31' });
        const valid = term({ erpId: 'c-new' });

        it('passes an order on a valid selected contract although another one is expired', () => {
            expect(run([expired, valid], undefined, subject(), 'c-new')).toEqual([]);
        });

        it('flags an order on an expired selected contract although another one is valid', () => {
            const [f] = run([expired, valid], undefined, subject(), 'c-old');
            expect(f.facts).toMatchObject({ contracts: [{ erpId: 'c-old', status: 'expired' }] });
        });

        it('judges the selected contract on both inclusive term edges', () => {
            expect(run([expired, valid], '2026-01-01', subject(), 'c-new')).toEqual([]);
            expect(run([expired, valid], '2026-12-31', subject(), 'c-new')).toEqual([]);
            expect(run([expired, valid], '2025-12-31', subject(), 'c-new')).toHaveLength(1);
            expect(run([expired, valid], '2027-01-01', subject(), 'c-new')).toHaveLength(1);
        });

        it('keeps scanning all contracts without a selection or when it is not one of the line contracts', () => {
            expect(run([expired, valid])).toEqual([]);
            expect(run([expired, valid], undefined, subject(), 'c-other-org')).toEqual([]);
            expect(run([expired], undefined, subject(), 'c-other-org')).toHaveLength(1);
        });

        it('does not match a contract without an ERP id to a missing selection', () => {
            expect(run([term({ erpId: null, validTo: '2025-01-01' }), valid])).toEqual([]);
        });
    });
});
