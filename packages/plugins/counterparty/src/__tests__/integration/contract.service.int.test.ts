import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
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
import { ContractTypeSetting } from '../../entities/contract-type-setting.entity';
import { TestContractTypeSetting } from './contract-table.fixture';

// Hand-rolled table mirrors the production schema on real Postgres (no DB mocking).
// VendureEntity's primary column needs a bootstrapped EntityIdStrategy; a bare DataSource has none.
@Entity('contract')
class TestContract {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ type: 'varchar', nullable: true }) erpId!: string | null;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) organizationId!: string;
    @Column({ type: 'varchar' }) priceTypeId!: string;
    @Column({ type: 'varchar', nullable: true }) creditLimit!: string | null;
    @Column({ type: 'varchar', nullable: true }) currency!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) controlledIndividually!: boolean | null;
    @Column({ type: 'int', nullable: true }) debtDaysLimit!: number | null;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar' }) contractKind!: string;
    @Column({ type: 'varchar', nullable: true }) paymentKind!: string | null;
    @Column({ type: 'int', nullable: true }) paymentDelayDays!: number | null;
    @Column({ type: 'varchar' }) contractType!: string;
    @Column({ type: 'varchar', nullable: true }) brandManufacturerId!: string | null;
}

let dataSource: DataSource;
let service: ContractService;
const ctx = {} as RequestContext;

const { schema, extra } = testSchemaOptions('contract_service');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestContract, ContractErp, TestContractTypeSetting],
        synchronize: true,
    });
    await dataSource.initialize();

    const connectionShim = {
        getRepository: (_ctx: unknown, entity: unknown) => {
            if (entity === ContractTypeSetting)
                return dataSource.getRepository(TestContractTypeSetting);
            return dataSource.getRepository(entity === ContractErp ? ContractErp : TestContract);
        },
        withTransaction: (_ctx: unknown, work: (c: unknown) => unknown) => work(_ctx),
    } as unknown as TransactionalConnection;

    service = new ContractService(connectionShim, new ContractErpMirrorService(connectionShim), {
        next: async () => String(Math.random()).slice(2, 9),
    } as never);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.getRepository(TestContract).clear();
});

const baseFields = {
    counterpartyId: 'local-cp-1',
    organizationId: 'org-1',
    priceTypeId: 'pt-1',
    isActive: true,
    contractKind: 'СПокупателем',
    contractType: 'ТоварыИУслуги',
    controlledIndividually: false,
    debtDaysLimit: null,
    paymentDelayDays: null,
};

describe('ContractService.upsertActiveState (real Postgres)', () => {
    it('creates a row on the first event', async () => {
        await service.upsertActiveState(ctx, 'erp-contract-1', {
            ...baseFields,
            name: 'General contract',
        });

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-1' } });
        expect(row).not.toBeNull();
        expect(row?.name).toBe('General contract');
        expect(row?.counterpartyId).toBe('local-cp-1');
        expect(row?.isActive).toBe(true);
    });

    it('updates an existing row on a subsequent event', async () => {
        await service.upsertActiveState(ctx, 'erp-contract-2', {
            ...baseFields,
            name: 'Initial name',
            creditLimit: '10000',
            controlledIndividually: true,
        });

        await service.upsertActiveState(ctx, 'erp-contract-2', {
            ...baseFields,
            name: 'Updated name',
            isActive: false,
            creditLimit: '20000',
            controlledIndividually: false,
        });

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-2' } });
        expect(row?.name).toBe('Updated name');
        expect(row?.isActive).toBe(false);
        expect(row?.creditLimit).toBe('20000');
        expect(row?.controlledIndividually).toBe(false);
    });

    // A deletion tombstone carries no name, so a new erpId with no name must be deferred,
    // never created with a blank name (see CounterpartyService.upsertActiveState).
    it('defers creation (does not create) when a tombstone arrives for an erpId never seen before', async () => {
        await service.upsertActiveState(ctx, 'erp-contract-unseen', {
            ...baseFields,
            name: null,
            isActive: false,
        });

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-unseen' } });
        expect(row).toBeNull();
    });

    it('deactivates an already-known contract on a tombstone without touching its name', async () => {
        await service.upsertActiveState(ctx, 'erp-contract-3', {
            ...baseFields,
            name: 'Real contract',
        });

        await service.upsertActiveState(ctx, 'erp-contract-3', {
            ...baseFields,
            name: null,
            isActive: false,
        });

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-3' } });
        expect(row?.name).toBe('Real contract');
        expect(row?.isActive).toBe(false);
    });

    it('findByErpId returns null for an unknown erpId', async () => {
        expect(await service.findByErpId(ctx, 'nope')).toBeNull();
    });
});

describe('ContractService contract types (real Postgres)', () => {
    it('takes the ERP type on an edited contract and offers a non-credit one for no order', async () => {
        const settings = dataSource.getRepository(TestContractTypeSetting);
        await settings.save({ code: 'type-equipment', nonCredit: true });
        try {
            const event = { ...baseFields, name: 'Equipment', counterpartyId: 'cp-eq' };
            await service.upsertActiveState(ctx, 'erp-eq', event);
            await dataSource
                .getRepository(TestContract)
                .update({ erpId: 'erp-eq' }, { version: 1 });
            expect(await service.findActiveForCounterparty(ctx, 'cp-eq')).toHaveLength(1);

            await service.upsertActiveState(ctx, 'erp-eq', {
                ...event,
                contractType: 'type-equipment',
            });

            const stored = await service.findByErpId(ctx, 'erp-eq');
            expect(stored?.contractType).toBe('type-equipment');
            expect(await service.findActiveForCounterparty(ctx, 'cp-eq')).toEqual([]);
            const counterparty = { id: 'cp-eq', mainContractId: 'erp-eq' };
            expect(await service.resolveOrderContract(ctx, counterparty, 'erp-eq')).toBeNull();
        } finally {
            await settings.clear();
        }
    });
});

describe('ContractService.deactivateTombstone (real Postgres)', () => {
    it('deactivates an existing row by erpId without touching its other fields', async () => {
        await service.upsertActiveState(ctx, 'erp-contract-4', {
            ...baseFields,
            name: 'Real contract',
            creditLimit: '5000',
        });

        await service.deactivateTombstone(ctx, 'erp-contract-4');

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-4' } });
        expect(row?.isActive).toBe(false);
        expect(row?.name).toBe('Real contract');
        expect(row?.creditLimit).toBe('5000');
    });

    it('is a no-op for an erpId never seen before — never fabricates a row', async () => {
        await service.deactivateTombstone(ctx, 'erp-contract-unseen-2');

        const row = await dataSource
            .getRepository(TestContract)
            .findOne({ where: { erpId: 'erp-contract-unseen-2' } });
        expect(row).toBeNull();
    });
});

describe('ContractService order contract lookup (real Postgres)', () => {
    const seed = (erpId: string, counterpartyId: string, isActive = true): Promise<void> =>
        service.upsertActiveState(ctx, erpId, {
            ...baseFields,
            name: erpId,
            counterpartyId,
            isActive,
        });

    it('lists only the active contracts of the given counterparty', async () => {
        await seed('c-b', 'cp-1');
        await seed('c-a', 'cp-1');
        await seed('c-off', 'cp-1', false);
        await seed('c-other', 'cp-2');

        const found = await service.findActiveForCounterparty(ctx, 'cp-1');

        expect(found.map(c => c.erpId)).toEqual(['c-a', 'c-b']);
    });

    it('uses the selected contract, falls back to the main one, never crosses counterparties', async () => {
        await seed('c-main', 'cp-1');
        await seed('c-picked', 'cp-1');
        await seed('c-foreign', 'cp-2');
        const counterparty = { id: 'cp-1', mainContractId: 'c-main' };

        const picked = await service.resolveOrderContract(ctx, counterparty, 'c-picked');
        const foreign = await service.resolveOrderContract(ctx, counterparty, 'c-foreign');
        const none = await service.resolveOrderContract(ctx, counterparty, null);

        expect(picked?.erpId).toBe('c-picked');
        expect(foreign?.erpId).toBe('c-main');
        expect(none?.erpId).toBe('c-main');
    });

    it('falls back to another active contract when the main one is inactive, else null', async () => {
        await seed('c-main', 'cp-1', false);
        const counterparty = { id: 'cp-1', mainContractId: 'c-main' };

        expect(await service.resolveOrderContract(ctx, counterparty, null)).toBeNull();

        await seed('c-zeta', 'cp-1');
        await seed('c-alpha', 'cp-1');
        const picked = await service.resolveOrderContract(ctx, counterparty, null);

        expect(picked?.erpId).toBe('c-alpha');
        expect(await service.resolveOrderContract(ctx, counterparty, null)).toEqual(picked);
    });
});
