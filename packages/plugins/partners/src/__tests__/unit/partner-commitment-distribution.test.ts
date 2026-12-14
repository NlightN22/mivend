import { describe, expect, it } from 'vitest';

import { coverage, isUnderDistributed } from '../../commitment/partner-commitment-distribution';
import { planFacts } from '../../commitment/partner-commitment-fact';

const share = (target: string, counted = true) => ({ target, counted });

describe('coverage', () => {
    it('reports the gap or the surplus exactly', () => {
        expect(coverage('0.3', [share('0.1'), share('0.2')])).toEqual({
            distributed: '0.300',
            undistributed: '0.000',
            surplus: '0.000',
        });
        expect(coverage('10', [share('4'), share('9', false)]).undistributed).toBe('6.000');
        expect(coverage('10', [share('12')]).surplus).toBe('2.000');
    });

    it('requires both levels to be covered', () => {
        const part = (target: string, contract: string) => ({
            ...share(target),
            contracts: [share(contract)],
        });
        expect(isUnderDistributed('10', [part('10', '10')])).toBe(false);
        expect(isUnderDistributed('10', [part('9', '10')])).toBe(true);
        expect(isUnderDistributed('10', [part('10', '9')])).toBe(true);
    });
});

describe('planFacts', () => {
    const header = { validFrom: '2027-01-01', validTo: '2027-12-31' };
    const node = {
        key: 'partner',
        counterpartyId: null,
        scope: 'contract',
        brandManufacturerId: null,
        productCategoryId: null,
    };
    const link = (counterpartyId: number, validFrom: string, validTo: string | null) =>
        ({ counterpartyId, validFrom, validTo }) as never;
    const parties = new Map([
        [1, { erpId: 'a', organizationIds: ['o'] }],
        [2, { erpId: 'b', organizationIds: ['o'] }],
    ]);

    it('counts each counterparty only for the days it belonged to the partner', () => {
        const plan = planFacts(
            header,
            [node],
            [link(1, '2026-01-01', null), link(2, '2026-01-01', '2027-04-01')],
            parties,
        );
        expect(plan.requests.map(r => [r.counterpartyErpIds, r.from, r.to])).toEqual([
            [['a'], '2027-01-01', '2027-12-31'],
            [['b'], '2027-01-01', '2027-03-31'],
        ]);
    });

    it('drops links outside the period and says awaiting when nothing has an ERP id', () => {
        const outside = planFacts(header, [node], [link(1, '2028-01-01', null)], parties);
        expect(outside.requests).toEqual([]);
        const awaiting = planFacts(header, [node], [link(3, '2026-01-01', null)], new Map());
        expect(awaiting.awaiting.has('partner')).toBe(true);
    });
});
