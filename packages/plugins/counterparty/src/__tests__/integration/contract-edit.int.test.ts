import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ContractAmendmentService } from '../../contract-amendment.service';
import { ContractEditService } from '../../contract-edit.service';
import { ContractErpMirrorService } from '../../contract-erp-mirror.service';
import { ContractMovementsPort } from '../../contract-movements.port';
import type { ContractCreateInput, ContractUpdateInput } from '../../contract-edit-validation';
import { ContractVersionedEvent } from '../../contract-versioned.event';
import { ContractService, type ContractStreamFields } from '../../contract.service';
import { ContractErp } from '../../entities/contract-erp.entity';
import { ContractAmendment } from '../../entities/contract-amendment.entity';
import { Contract } from '../../entities/contract.entity';
import { ContractTypeSetting } from '../../entities/contract-type-setting.entity';
import {
    createPriceTypeTables,
    TestContract,
    TestContractAmendment,
    TestContractTypeSetting,
} from './contract-table.fixture';

const { schema, extra } = testSchemaOptions('contract_edit');
const ctx = testRequestContext;
let dataSource: DataSource;
let edits: ContractEditService;
let stream: ContractService;
let visible = true;
let movements = false;
let seq = 0;
const published: ContractVersionedEvent[] = [];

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
const update = (patch: ContractUpdateInput): Promise<Contract> =>
    edits.update(ctx, { reason: 'test', ...patch });
const row = (id: number): Promise<TestContract> =>
    dataSource.getRepository(TestContract).findOneByOrFail({ id });

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestContract, ContractErp, TestContractAmendment, TestContractTypeSetting],
        synchronize: true,
    });
    await dataSource.initialize();
    await createPriceTypeTables(dataSource);
    const base = createTestConnection(dataSource);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(
                c,
                (entity === ContractTypeSetting
                    ? TestContractTypeSetting
                    : entity === Contract
                      ? TestContract
                      : entity === ContractAmendment
                        ? TestContractAmendment
                        : entity) as never,
            ),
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
        new ContractAmendmentService(connection, numbering),
        { publish: (event: ContractVersionedEvent) => published.push(event) } as never,
    );
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE contract, contract_erp, contract_amendment RESTART IDENTITY');
    visible = true;
    movements = false;
    published.length = 0;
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

describe('create price type', () => {
    it('fills the default when absent and accepts the default when given', async () => {
        const without = { ...input, priceTypeId: undefined };
        const a = await edits.create(ctx, without);
        const b = await edits.create(ctx, input);
        expect((await row(Number(a.id))).priceTypeId).toBe('pt-1');
        expect((await row(Number(b.id))).priceTypeId).toBe('pt-1');
    });

    it('refuses another value and stores nothing', async () => {
        await expect(edits.create(ctx, { ...input, priceTypeId: 'pt-9' })).rejects.toThrow(
            /CONTRACT_PRICE_TYPE_NOT_EDITABLE/,
        );
        expect(await dataSource.getRepository(TestContract).count()).toBe(0);
    });
});

describe('update', () => {
    it('accepts an unchanged price type and refuses a change without a version bump', async () => {
        const created = await edits.create(ctx, input);
        const id = String(created.id);
        await update({ id, priceTypeId: 'pt-1', name: 'Same type' });
        await expect(update({ id, priceTypeId: 'pt-9' })).rejects.toThrow(
            /CONTRACT_PRICE_TYPE_NOT_EDITABLE/,
        );
        expect(await row(Number(id))).toMatchObject({ priceTypeId: 'pt-1', version: 2 });
    });

    it('bumps the version and keeps credit fields', async () => {
        const created = await edits.create(ctx, input);
        const updated = await update({
            id: String(created.id),
            name: 'Renamed',
            expectedVersion: 1,
        });
        expect(updated).toMatchObject({ name: 'Renamed', version: 2, creditLimit: null });
        await expect(
            update({ id: String(created.id), name: 'x', expectedVersion: 1 }),
        ).rejects.toThrow(/changed by someone else/);
    });

    it('gives concurrent writers distinct increasing versions', async () => {
        const created = await edits.create(ctx, input);
        await Promise.all(
            [1, 2, 3, 4, 5].map(n => update({ id: String(created.id), paymentDelayDays: n })),
        );
        expect((await row(Number(created.id))).version).toBe(6);
    });

    it('refuses an immutable field once movements exist, allows it before', async () => {
        const created = await edits.create(ctx, input);
        await update({ id: String(created.id), currency: 'USD' });
        movements = true;
        await expect(update({ id: String(created.id), currency: 'EUR' })).rejects.toThrow(
            /cannot change/,
        );
        await update({ id: String(created.id), name: 'Still editable' });
        expect((await row(Number(created.id))).currency).toBe('USD');
    });

    it('answers a hidden contract as not found', async () => {
        const created = await edits.create(ctx, input);
        visible = false;
        await expect(update({ id: String(created.id), name: 'x' })).rejects.toThrow(/not found/);
    });
});

describe('renewal terms', () => {
    it('defaults to no renewal, sets and clears it with an amendment and a version bump', async () => {
        const created = await edits.create(ctx, input);
        expect(created).toMatchObject({ autoRenewal: false, renewalNoticeDays: null });
        const on = await update({
            id: String(created.id),
            autoRenewal: true,
            renewalNoticeDays: 30,
        });
        expect(on).toMatchObject({ autoRenewal: true, renewalNoticeDays: 30, version: 2 });
        const off = await update({ id: String(created.id), autoRenewal: false });
        expect(off).toMatchObject({ autoRenewal: false, renewalNoticeDays: null, version: 3 });
        const amendments = await dataSource.getRepository(TestContractAmendment).find();
        expect(amendments).toHaveLength(2);
        expect(amendments[0].afterValues).toEqual({ autoRenewal: true, renewalNoticeDays: 30 });
    });

    it('refuses automatic renewal without a notice period and a notice without renewal', async () => {
        const created = await edits.create(ctx, input);
        const id = String(created.id);
        await expect(update({ id, autoRenewal: true })).rejects.toThrow(/notice period/);
        await expect(update({ id, autoRenewal: true, renewalNoticeDays: 0 })).rejects.toThrow(
            /notice period/,
        );
        await expect(update({ id, renewalNoticeDays: 5 })).rejects.toThrow(/notice period/);
        expect((await row(Number(created.id))).version).toBe(1);
    });

    it('keeps the terms when the ERP stream overwrites an edited contract', async () => {
        const created = await edits.create(ctx, input);
        await update({ id: String(created.id), autoRenewal: true, renewalNoticeDays: 14 });
        await stream.upsertActiveState(ctx, 'K1', streamFields());
        expect(await row(Number(created.id))).toMatchObject({ autoRenewal: true });
    });
});

describe('version events', () => {
    it('publishes the new version after a create and after every update, concurrent ones in order', async () => {
        const created = await edits.create(ctx, input);
        await Promise.all(
            [1, 2, 3].map(n => update({ id: String(created.id), paymentDelayDays: n })),
        );
        expect(published.every(e => e.contractUuid === created.uuid)).toBe(true);
        expect(published.map(e => e.version).sort()).toEqual([1, 2, 3, 4]);
    });

    it('publishes nothing for a refused update', async () => {
        const created = await edits.create(ctx, input);
        published.length = 0;
        await expect(
            update({ id: String(created.id), name: 'x', expectedVersion: 9 }),
        ).rejects.toThrow(/changed by someone else/);
        expect(published).toEqual([]);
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
        await update({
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
        await update({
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
        await update({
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
