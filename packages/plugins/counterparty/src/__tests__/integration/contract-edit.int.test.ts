import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ContractEditService } from '../../contract-edit.service';
import { ContractErpMirrorService } from '../../contract-erp-mirror.service';
import { ContractMovementsPort } from '../../contract-movements.port';
import type { ContractCreateInput } from '../../contract-edit-validation';
import { ContractService, type ContractStreamFields } from '../../contract.service';
import { ContractErp } from '../../entities/contract-erp.entity';
import { Contract } from '../../entities/contract.entity';

@Entity('contract')
class TestContract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true, unique: true }) erpId!: string | null;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', unique: true }) number!: string;
    @Column({ type: 'int', default: 0 }) version!: number;
    @Column({ type: 'date', nullable: true }) contractDate!: string | null;
    @Column({ type: 'date', nullable: true }) validFrom!: string | null;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
    @Column({ type: 'varchar', nullable: true }) settlementMode!: string | null;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) organizationId!: string;
    @Column({ type: 'varchar' }) priceTypeId!: string;
    @Column({ type: 'varchar', nullable: true }) creditLimit!: string | null;
    @Column({ type: 'varchar', nullable: true }) effectiveCreditLimit!: string | null;
    @Column({ type: 'varchar', nullable: true }) currency!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) controlledIndividually!: boolean | null;
    @Column({ type: 'int', nullable: true }) debtDaysLimit!: number | null;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar' }) contractKind!: string;
    @Column({ type: 'varchar', nullable: true }) paymentKind!: string | null;
    @Column({ type: 'int', nullable: true }) paymentDelayDays!: number | null;
    @Column({ type: 'varchar' }) contractType!: string;
    @Column({ type: 'boolean', nullable: true }) isCustomerContract!: boolean | null;
    @Column({ type: 'varchar', nullable: true }) brandManufacturerId!: string | null;
}

const { schema, extra } = testSchemaOptions('contract_edit');
const ctx = testRequestContext;
let dataSource: DataSource;
let edits: ContractEditService;
let stream: ContractService;
let visible = true;
let movements = false;
let seq = 0;

const input: ContractCreateInput = {
    counterpartyId: '7',
    name: 'Supply',
    organizationId: 'org-1',
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    priceTypeId: 'pt-1',
    paymentKind: 'bank',
    contractType: 'type-1',
    contractKind: 'kind-1',
    settlementMode: 'by-orders',
    currency: 'RUB',
};
const streamFields = (over: Partial<ContractStreamFields> = {}): ContractStreamFields => ({
    name: 'ERP name',
    counterpartyId: '7',
    organizationId: 'org-1',
    priceTypeId: 'pt-1',
    isActive: true,
    contractKind: 'kind-1',
    contractType: 'type-1',
    controlledIndividually: false,
    debtDaysLimit: null,
    paymentDelayDays: null,
    ...over,
});
const row = (id: number): Promise<TestContract> =>
    dataSource.getRepository(TestContract).findOneByOrFail({ id });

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
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (entity === Contract ? TestContract : entity) as never),
    } as unknown as TransactionalConnection;
    const numbering = { next: async () => String(++seq).padStart(7, '0') } as never;
    const mover = { hasMovements: async () => movements } as unknown as ContractMovementsPort;
    stream = new ContractService(connection, new ContractErpMirrorService(connection), numbering);
    edits = new ContractEditService(
        connection,
        { findOneVisible: async () => (visible ? { id: 7 } : null) } as never,
        { assertCounterpartyWritable: async () => undefined } as never,
        numbering,
        mover,
        { maxTermMonths: async () => 12 } as never,
        { assertKnown: async () => undefined } as never,
        { isExternalIdAllowed: async () => true } as never,
    );
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE contract, contract_erp RESTART IDENTITY');
    visible = true;
    movements = false;
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('create', () => {
    it('assigns identity, version 1, no ERP id and no credit terms', async () => {
        const created = await edits.create(ctx, input);
        const stored = await row(Number(created.id));
        expect(stored.uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(stored.number).toBe('0000001');
        expect(stored).toMatchObject({
            version: 1,
            erpId: null,
            creditLimit: null,
            debtDaysLimit: null,
        });
    });

    it('refuses a term over the maximum and a counterparty out of reach', async () => {
        await expect(edits.create(ctx, { ...input, validTo: '2027-06-01' })).rejects.toThrow(
            /maximum/,
        );
        visible = false;
        await expect(edits.create(ctx, input)).rejects.toThrow(/not found/);
        expect(await dataSource.getRepository(TestContract).count()).toBe(0);
    });
});

describe('update', () => {
    it('bumps the version and keeps credit fields', async () => {
        const created = await edits.create(ctx, input);
        const updated = await edits.update(ctx, {
            id: String(created.id),
            name: 'Renamed',
            expectedVersion: 1,
        });
        expect(updated).toMatchObject({ name: 'Renamed', version: 2, creditLimit: null });
        await expect(
            edits.update(ctx, { id: String(created.id), name: 'x', expectedVersion: 1 }),
        ).rejects.toThrow(/changed by someone else/);
    });

    it('gives concurrent writers distinct increasing versions', async () => {
        const created = await edits.create(ctx, input);
        await Promise.all(
            [1, 2, 3, 4, 5].map(n =>
                edits.update(ctx, { id: String(created.id), paymentDelayDays: n }),
            ),
        );
        expect((await row(Number(created.id))).version).toBe(6);
    });

    it('refuses an immutable field once movements exist, allows it before', async () => {
        const created = await edits.create(ctx, input);
        await edits.update(ctx, { id: String(created.id), currency: 'USD' });
        movements = true;
        await expect(
            edits.update(ctx, { id: String(created.id), currency: 'EUR' }),
        ).rejects.toThrow(/cannot change/);
        await edits.update(ctx, { id: String(created.id), name: 'Still editable' });
        expect((await row(Number(created.id))).currency).toBe('USD');
    });

    it('answers a hidden contract as not found', async () => {
        const created = await edits.create(ctx, input);
        visible = false;
        await expect(edits.update(ctx, { id: String(created.id), name: 'x' })).rejects.toThrow(
            /not found/,
        );
    });
});

describe('the contract stream', () => {
    it('overwrites everything on a contract never edited in mivend', async () => {
        await stream.upsertActiveState(ctx, 'K1', streamFields());
        await stream.upsertActiveState(
            ctx,
            'K1',
            streamFields({ name: 'ERP renamed', creditLimit: '100' }),
        );
        expect(await row(1)).toMatchObject({ name: 'ERP renamed', creditLimit: '100', version: 0 });
    });

    it('keeps portal-owned fields of an edited contract and still writes ERP-owned ones', async () => {
        await stream.upsertActiveState(ctx, 'K1', streamFields());
        await edits.update(ctx, {
            id: '1',
            name: 'Portal name',
            validFrom: '2026-01-01',
            validTo: '2026-12-01',
        });
        await stream.upsertActiveState(
            ctx,
            'K1',
            streamFields({
                name: 'ERP again',
                priceTypeId: 'pt-9',
                creditLimit: '500',
                debtDaysLimit: 10,
                controlledIndividually: true,
            }),
        );
        expect(await row(1)).toMatchObject({
            name: 'Portal name',
            priceTypeId: 'pt-1',
            creditLimit: '500',
            debtDaysLimit: 10,
            controlledIndividually: true,
        });
        const mirrored = await dataSource
            .getRepository(ContractErp)
            .findOneByOrFail({ erpId: 'K1' });
        expect(mirrored).toMatchObject({ name: 'ERP again', priceTypeId: 'pt-9' });
    });

    it('applies an ERP deletion mark to an edited contract and never re-activates it', async () => {
        await stream.upsertActiveState(ctx, 'K1', streamFields());
        await edits.update(ctx, {
            id: '1',
            name: 'Portal name',
            validFrom: '2026-01-01',
            validTo: '2026-12-01',
        });
        await stream.upsertActiveState(ctx, 'K1', streamFields({ isActive: false }));
        expect((await row(1)).isActive).toBe(false);
        await stream.upsertActiveState(ctx, 'K1', streamFields({ isActive: true }));
        expect((await row(1)).isActive).toBe(false);
    });

    it('keeps an edited contract active when the ERP sends active', async () => {
        await stream.upsertActiveState(ctx, 'K1', streamFields());
        await edits.update(ctx, {
            id: '1',
            name: 'Portal name',
            validFrom: '2026-01-01',
            validTo: '2026-12-01',
        });
        await stream.upsertActiveState(ctx, 'K1', streamFields({ isActive: true }));
        expect((await row(1)).isActive).toBe(true);
    });

    it('never matches a contract awaiting the ERP', async () => {
        await edits.create(ctx, input);
        await stream.upsertActiveState(ctx, 'K2', streamFields());
        expect(await dataSource.getRepository(TestContract).count()).toBe(2);
    });
});
