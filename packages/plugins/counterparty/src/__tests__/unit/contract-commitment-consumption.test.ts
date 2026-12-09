import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ContractCommitmentConsumptionService } from '../../contract-commitment-consumption.service';
import {
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type ConsumptionFigure,
    type ConsumptionRequest,
} from '../../contract-consumption.port';
import type { ContractCommitment } from '../../entities/contract-commitment.entity';
import type { Contract } from '../../entities/contract.entity';

const ctx = {} as RequestContext;
const contract = (patch: Partial<Contract> = {}): Contract =>
    ({
        id: 1,
        erpId: 'k1',
        organizationId: 'org-1',
        currency: 'RUB',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
        isActive: true,
        ...patch,
    }) as Contract;
const commitment = (patch: Partial<ContractCommitment> = {}): ContractCommitment =>
    ({
        id: 10,
        uuid: 'u-10',
        kind: 'volume',
        scope: 'contract',
        brandManufacturerId: null,
        productCategoryId: null,
        target: '1000.000',
        validFrom: null,
        validTo: null,
        ...patch,
    }) as ContractCommitment;

function setup(figures: Record<string, ConsumptionFigure[]>): {
    service: ContractCommitmentConsumptionService;
    fetch: ReturnType<typeof vi.fn>;
} {
    const port = new ContractConsumptionPort();
    const fetch = vi.fn(async (_c: RequestContext, requests: readonly ConsumptionRequest[]) => {
        void requests;
        return new Map(Object.entries(figures));
    });
    port.register({ fetch });
    return { service: new ContractCommitmentConsumptionService(port), fetch };
}

describe('commitment consumption', () => {
    it('asks for the contract term by default and the brand or category of the scope only', async () => {
        const { service, fetch } = setup({});
        await service.compute(ctx, [
            { commitment: commitment(), contract: contract(), counterpartyErpId: 'c1' },
            {
                commitment: commitment({
                    id: 11,
                    uuid: 'u-11',
                    scope: 'brand',
                    brandManufacturerId: 'b1',
                    validFrom: '2026-02-01',
                    validTo: '2026-03-01',
                }),
                contract: contract(),
                counterpartyErpId: 'c1',
            },
        ]);
        expect(fetch.mock.calls[0][1]).toEqual([
            {
                key: 'u-10',
                counterpartyErpId: 'c1',
                contractErpId: 'k1',
                organizationId: 'org-1',
                from: '2026-01-01',
                to: '2026-12-31',
                manufacturerId: null,
                productCategoryId: null,
            },
            expect.objectContaining({
                key: 'u-11',
                from: '2026-02-01',
                to: '2026-03-01',
                manufacturerId: 'b1',
            }),
        ]);
    });

    it('sums the quantity over currencies and the amount only in the contract currency', async () => {
        const rows = [
            { currency: 'RUB', quantity: '10.000', amount: '100.00' },
            { currency: 'USD', quantity: '5.000', amount: '900.00' },
        ];
        const { service } = setup({ 'u-10': rows, 'u-11': rows });
        const out = await service.compute(ctx, [
            { commitment: commitment(), contract: contract(), counterpartyErpId: 'c1' },
            {
                commitment: commitment({
                    id: 11,
                    uuid: 'u-11',
                    kind: 'amount',
                    target: '1000.000',
                }),
                contract: contract(),
                counterpartyErpId: 'c1',
            },
        ]);
        expect(out.get('10')).toMatchObject({ state: 'OK', consumed: '15.000', percent: '1.5' });
        expect(out.get('11')).toMatchObject({ state: 'OK', consumed: '100.000', percent: '10.0' });
    });

    it('reports no sales as a real zero, but a contract without ERP id or term as a state', async () => {
        const { service, fetch } = setup({});
        const out = await service.compute(ctx, [
            { commitment: commitment(), contract: contract(), counterpartyErpId: 'c1' },
            {
                commitment: commitment({ id: 11, uuid: 'u-11' }),
                contract: contract({ erpId: null }),
                counterpartyErpId: 'c1',
            },
            {
                commitment: commitment({ id: 12, uuid: 'u-12' }),
                contract: contract({ validFrom: null, validTo: null }),
                counterpartyErpId: 'c1',
            },
        ]);
        expect(out.get('10')).toMatchObject({ state: 'OK', consumed: '0.000' });
        expect(out.get('11')).toEqual({ state: 'AWAITING_ERP' });
        expect(out.get('12')).toEqual({ state: 'NO_TERM' });
        expect(fetch.mock.calls[0][1]).toHaveLength(1);
    });

    it('does not call the source when nothing is readable', async () => {
        const { service, fetch } = setup({});
        await service.compute(ctx, [
            {
                commitment: commitment(),
                contract: contract({ erpId: null }),
                counterpartyErpId: 'c1',
            },
        ]);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('fails closed: a source error and a missing source both throw, never a zero', async () => {
        const port = new ContractConsumptionPort();
        const service = new ContractCommitmentConsumptionService(port);
        const subject = { commitment: commitment(), contract: contract(), counterpartyErpId: 'c1' };
        expect(() => service.compute(ctx, [subject])).rejects.toBeInstanceOf(
            ContractConsumptionUnavailableError,
        );
        port.register({
            fetch: async () => {
                throw new ContractConsumptionUnavailableError('UNAVAILABLE: down');
            },
        });
        await expect(service.compute(ctx, [subject])).rejects.toThrow(/unavailable/);
    });
});
