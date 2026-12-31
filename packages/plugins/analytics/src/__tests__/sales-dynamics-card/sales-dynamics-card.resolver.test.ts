import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SalesDynamicsCardResolver } from '../../sales-dynamics-card/sales-dynamics-card.resolver';

const ctx = {} as RequestContext;
const input = {
    from: new Date('2026-11-01T00:00:00Z'),
    to: new Date('2026-12-01T00:00:00Z'),
};
const card = {
    state: 'OK',
    months: [],
    lineBasis: false,
    currencies: [],
    unresolvedCurrencies: [],
};

const make = (visibleErpId: string | null, contract: object | null = null) => {
    const service = { query: vi.fn().mockResolvedValue(card) };
    const scope = { customerErpIdFor: vi.fn().mockResolvedValue(visibleErpId) };
    const contracts = { findById: vi.fn().mockResolvedValue(contract) };
    return {
        service,
        scope,
        resolver: new SalesDynamicsCardResolver(
            service as never,
            scope as never,
            contracts as never,
        ),
    };
};

describe('SalesDynamicsCardResolver scope', () => {
    it('reads a visible counterparty by its ERP id', async () => {
        const { resolver, service } = make('erp-1');
        await resolver.counterpartySalesDynamics(ctx, '1', input);
        expect(service.query.mock.calls[0][1]).toMatchObject({
            counterpartyErpIds: ['erp-1'],
            contractErpIds: [],
        });
    });

    it('asks the service nothing for a counterparty the viewer cannot see', async () => {
        const { resolver, service } = make(null);
        await resolver.counterpartySalesDynamics(ctx, '1', input);
        expect(service.query).not.toHaveBeenCalled();
    });

    it('checks the contract counterparty and sends both ids', async () => {
        const { resolver, service, scope } = make('erp-1', { erpId: 'k-1', counterpartyId: '7' });
        await resolver.contractSalesDynamics(ctx, '9', input);
        expect(scope.customerErpIdFor).toHaveBeenCalledWith(ctx, '7');
        expect(service.query.mock.calls[0][1]).toMatchObject({
            counterpartyErpIds: ['erp-1'],
            contractErpIds: ['k-1'],
        });
    });

    it('asks nothing for a contract of a hidden counterparty, a missing one or one without an ERP id', async () => {
        for (const [visible, contract] of [
            [null, { erpId: 'k-1', counterpartyId: '7' }],
            ['erp-1', null],
            ['erp-1', { erpId: null, counterpartyId: '7' }],
        ] as const) {
            const { resolver, service } = make(visible, contract);
            await resolver.contractSalesDynamics(ctx, '9', input);
            expect(service.query).not.toHaveBeenCalled();
        }
    });
});
