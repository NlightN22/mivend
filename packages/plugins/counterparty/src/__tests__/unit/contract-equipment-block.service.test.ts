import { describe, expect, it, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { ContractEquipmentBlockService } from '../../contract-equipment-block.service';
import {
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type ConsumptionFigure,
    type ConsumptionRequest,
} from '../../contract-consumption.port';
import type { Contract } from '../../entities/contract.entity';

const ctx = {} as RequestContext;
const contract = (patch: Partial<Contract> = {}): Contract =>
    ({
        id: 5,
        uuid: 'u-5',
        number: '100',
        counterpartyId: '9',
        organizationId: 'org-1',
        currency: 'RUB',
        brandManufacturerId: 'brand-1',
        equipmentValueMinor: '1000000',
        equipmentWriteOffPercent: '10.00',
        validFrom: '2020-01-01',
        validTo: '2999-01-01',
        ...patch,
    }) as Contract;

function service(
    fetch: (requests: readonly ConsumptionRequest[]) => Map<string, ConsumptionFigure[]>,
): ContractEquipmentBlockService {
    const connection = {
        getRepository: () => ({ find: async () => [{ id: 9, erpId: 'cp-9' }] }),
    } as unknown as TransactionalConnection;
    const port = new ContractConsumptionPort();
    port.register({ fetch: async (_ctx, requests) => fetch(requests) });
    return new ContractEquipmentBlockService(connection, port);
}

describe('ContractEquipmentBlockService', () => {
    it('asks for the brand turnover of the counterparty without naming a contract and counts only the contract currency', async () => {
        const seen: ConsumptionRequest[] = [];
        const blocks = await service(requests => {
            seen.push(...requests);
            return new Map([
                [
                    'u-5',
                    [
                        { currency: 'RUB', quantity: '1', amount: '2500.50' },
                        { currency: 'USD', quantity: '1', amount: '99999' },
                    ],
                ],
            ]);
        }).forContracts(ctx, [contract()]);
        expect(seen[0]).toMatchObject({
            counterpartyErpId: 'cp-9',
            contractErpId: null,
            manufacturerId: 'brand-1',
            from: '2020-01-01',
        });
        expect(blocks[0]).toMatchObject({
            state: 'OK',
            turnoverMinor: '250050',
            writtenOffMinor: '25005',
            remainingMinor: '974995',
            termEnded: false,
            shortfallMinor: null,
        });
    });

    it('says UNAVAILABLE and never zeros when the source cannot answer', async () => {
        const blocks = await service(() => {
            throw new ContractConsumptionUnavailableError('down');
        }).forContracts(ctx, [contract()]);
        expect(blocks[0]).toMatchObject({
            state: 'UNAVAILABLE',
            writtenOffMinor: null,
            remainingMinor: null,
        });
    });

    it('degrades to UNAVAILABLE on any failure of the source, not only an unavailable one', async () => {
        const blocks = await service(() => {
            throw new Error('too large');
        }).forContracts(ctx, [contract()]);
        expect(blocks[0]).toMatchObject({ state: 'UNAVAILABLE', writtenOffMinor: null });
    });

    it('reports the shortfall of an ended term and skips contracts without both terms', async () => {
        const seen: ConsumptionRequest[] = [];
        const blocks = await service(requests => {
            seen.push(...requests);
            return new Map();
        }).forContracts(ctx, [
            contract({ validTo: '2021-01-01' }),
            contract({ id: 6, uuid: 'u-6', equipmentWriteOffPercent: null }),
        ]);
        expect(blocks).toHaveLength(1);
        expect(blocks[0]).toMatchObject({ termEnded: true, shortfallMinor: '1000000' });
        expect(seen[0]).toMatchObject({ to: '2021-01-01' });
    });

    it('counts nothing before the contract starts without asking the source', async () => {
        const fetch = vi.fn(() => new Map<string, ConsumptionFigure[]>());
        const blocks = await service(fetch).forContracts(ctx, [
            contract({ validFrom: '2998-01-01' }),
        ]);
        expect(fetch).not.toHaveBeenCalled();
        expect(blocks[0]).toMatchObject({ state: 'OK', writtenOffMinor: '0' });
    });
});
