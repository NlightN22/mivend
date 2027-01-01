import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractService } from '../../contract.service';
import { ContractErpMirrorService } from '../../contract-erp-mirror.service';
import { ContractErp } from '../../entities/contract-erp.entity';
import { TestContract } from './contract-table.fixture';

let dataSource: DataSource;
let service: ContractService;
let mirror: ContractErpMirrorService;
let numbers = 0;
const ctx = {} as RequestContext;
const { schema, extra } = testSchemaOptions('contract_echo_match');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestContract, ContractErp],
        synchronize: true,
    });
    await dataSource.initialize();
    const managerOf = (c: unknown): EntityManager =>
        (c as { manager?: EntityManager }).manager ?? dataSource.manager;
    const connection = {
        getRepository: (c: unknown, entity: unknown) =>
            managerOf(c).getRepository(entity === ContractErp ? ContractErp : TestContract),
        withTransaction: (_c: unknown, work: (c: unknown) => Promise<unknown>) =>
            dataSource.transaction(manager => work({ manager })),
    } as unknown as TransactionalConnection;
    mirror = new ContractErpMirrorService(connection);
    service = new ContractService(connection, mirror, {
        next: async () => String(++numbers).padStart(10, '0'),
    } as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE "contract", "contract_erp" RESTART IDENTITY CASCADE');
});

const echo = (externalUuid: string | null, counterpartyId = 'cp-1') => ({
    name: 'ERP name',
    counterpartyId,
    organizationId: 'org-erp',
    priceTypeId: 'pt-erp',
    isActive: true,
    contractKind: 'СПокупателем',
    contractType: 'Товары',
    controlledIndividually: false,
    debtDaysLimit: 30,
    paymentDelayDays: 14,
    creditLimit: '1000.00',
    externalUuid,
});

async function portalContract(counterpartyId = 'cp-1'): Promise<TestContract> {
    const repo = dataSource.getRepository(TestContract);
    return repo.save(
        repo.create({
            erpId: null,
            number: '1000000001',
            version: 3,
            counterpartyId,
            organizationId: 'org-portal',
            priceTypeId: 'pt-portal',
            name: 'Portal name',
            contractKind: 'СПокупателем',
            contractType: 'Товары',
            isActive: true,
        }),
    );
}

const rows = (): Promise<TestContract[]> => dataSource.getRepository(TestContract).find();

describe('ContractService.upsertActiveState: the echo of a contract mivend created', () => {
    it('gives the portal row the erpId instead of adding a second row, keeping its portal fields', async () => {
        const portal = await portalContract();
        await service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid));

        const all = await rows();
        expect(all).toHaveLength(1);
        expect(all[0]).toMatchObject({
            id: portal.id,
            erpId: 'erp-1',
            name: 'Portal name',
            organizationId: 'org-portal',
            debtDaysLimit: 30,
            creditLimit: '1000.00',
        });
    });

    it('applies a replayed echo to the same row', async () => {
        const portal = await portalContract();
        await service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid));
        await service.upsertActiveState(ctx, 'erp-1', { ...echo(portal.uuid), debtDaysLimit: 45 });

        const all = await rows();
        expect(all).toHaveLength(1);
        expect(all[0].debtDaysLimit).toBe(45);
    });

    it('leaves exactly one row when two echoes of the same contract arrive at once', async () => {
        const portal = await portalContract();
        await Promise.all([
            service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid)),
            service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid)),
        ]);

        const all = await rows();
        expect(all).toHaveLength(1);
        expect(all[0]).toMatchObject({ id: portal.id, erpId: 'erp-1' });
    });

    it('leaves one row when many echoes of one contract arrive at once, with and without a portal row', async () => {
        const portal = await portalContract();
        await Promise.all(
            Array.from({ length: 8 }, () =>
                service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid)),
            ),
        );
        await Promise.all(
            Array.from({ length: 8 }, () => service.upsertActiveState(ctx, 'erp-2', echo(null))),
        );

        const all = await rows();
        expect(all.map(r => r.erpId).sort()).toEqual(['erp-1', 'erp-2']);
        expect(all.find(r => r.erpId === 'erp-1')?.id).toBe(portal.id);
    });

    it('keeps one mirror row when many first writes of one erpId arrive at once', async () => {
        await Promise.all(
            Array.from({ length: 12 }, (_, i) => mirror.write(ctx, 'erp-m', { name: `n${i}` })),
        );

        expect(await dataSource.getRepository(ContractErp).countBy({ erpId: 'erp-m' })).toBe(1);
    });

    it('creates the ERP row when the echoed uuid is unknown or absent', async () => {
        await portalContract();
        await service.upsertActiveState(ctx, 'erp-2', echo('00000000-0000-4000-8000-000000000000'));
        await service.upsertActiveState(ctx, 'erp-3', echo(null));

        expect((await rows()).map(r => r.erpId).sort()).toEqual(['erp-2', 'erp-3', null]);
    });

    it('ignores an echoed value that is not a uuid and still creates the ERP row', async () => {
        await portalContract();
        await service.upsertActiveState(ctx, 'erp-junk', echo('not-a-uuid'));
        await service.upsertActiveState(
            ctx,
            'erp-braced',
            echo('{F8169883-5D1E-4B23-8380-04BE21FF4346}'),
        );

        expect((await rows()).map(r => r.erpId).sort()).toEqual(['erp-braced', 'erp-junk', null]);
    });

    it('never takes the contract of another counterparty', async () => {
        const portal = await portalContract('cp-2');
        await service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid, 'cp-1'));

        const all = await rows();
        expect(all).toHaveLength(2);
        expect(all.find(r => r.id === portal.id)?.erpId).toBeNull();
    });

    it('does not move a row that already holds another erpId', async () => {
        const repo = dataSource.getRepository(TestContract);
        const portal = await portalContract();
        await repo.update({ id: portal.id }, { erpId: 'erp-held' });
        await service.upsertActiveState(ctx, 'erp-1', echo(portal.uuid));

        expect((await rows()).map(r => r.erpId).sort()).toEqual(['erp-1', 'erp-held']);
    });
});
