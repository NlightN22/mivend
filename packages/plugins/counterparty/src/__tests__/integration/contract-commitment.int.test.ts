import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import { ContractCommitmentService } from '../../contract-commitment.service';
import { ContractCommitment } from '../../entities/contract-commitment.entity';
import { TestContractAmendment } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

export
@Entity('contract_commitment')
class TestContractCommitment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @Column({ type: 'varchar', unique: true }) number!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar' }) scope!: string;
    @Column({ type: 'varchar', nullable: true }) brandManufacturerId!: string | null;
    @Column({ type: 'varchar', nullable: true }) productCategoryId!: string | null;
    @Column({ type: 'numeric', precision: 18, scale: 3 }) target!: string;
    @Column({ type: 'varchar' }) mode!: string;
    @Column({ type: 'date', nullable: true }) validFrom!: string | null;
    @Column({ type: 'date', nullable: true }) validTo!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'date', nullable: true }) closedOn!: string | null;
}

const ctx = testRequestContext;
let h: Harness;
let service: ContractCommitmentService;
let contractId: string;

const volume = {
    kind: 'volume',
    scope: 'contract',
    target: '1000',
    mode: 'target',
    reason: 'annual volume agreed',
};
const rows = (): Promise<TestContractCommitment[]> =>
    h.dataSource.getRepository(TestContractCommitment).find({ order: { id: 'ASC' } });
const amendments = (): Promise<TestContractAmendment[]> =>
    h.dataSource.getRepository(TestContractAmendment).find({ order: { id: 'ASC' } });

beforeAll(async () => {
    h = await createHarness(
        'contract_commitment',
        [TestContractCommitment],
        [[ContractCommitment, TestContractCommitment]],
    );
    await h.dataSource.query(
        `CREATE TABLE manufacturer ("externalId" varchar, "isActive" boolean)`,
    );
    await h.dataSource.query(`CREATE TABLE collection_translation (slug varchar)`);
    await h.dataSource.query(
        `INSERT INTO manufacturer VALUES ('brand-1', true), ('brand-off', false)`,
    );
    await h.dataSource.query(`INSERT INTO collection_translation VALUES ('cat-cat-1')`);
    let n = 0;
    const numbering = { next: async () => String(++n).padStart(7, '0') } as never;
    service = new ContractCommitmentService(h.connection, h.edits, numbering, h.amendments);
});

beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE contract, contract_amendment, contract_commitment RESTART IDENTITY',
    );
    h.flags.visible = true;
    h.flags.writable = true;
    contractId = String((await h.edits.create(ctx, baseInput)).id);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('creating a commitment', () => {
    it('stores the row and writes one terms-change amendment in the same transaction', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        expect(created).toMatchObject({ kind: 'volume', target: '1000.000', isActive: true });
        const list = await amendments();
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ type: 'terms-change', reason: 'annual volume agreed' });
        expect(list[0].afterValues[`commitment.${created.number}.target`]).toBe('1000.000');
        expect(list[0].beforeValues[`commitment.${created.number}.target`]).toBeNull();
    });

    it('rolls the row back when the amendment is refused (no reason)', async () => {
        await expect(
            service.create(ctx, { contractId, ...volume, reason: undefined }),
        ).rejects.toThrow(/reason is required/);
        expect(await rows()).toHaveLength(0);
    });

    it('refuses unknown brand and category references and an inactive manufacturer', async () => {
        const brand = { ...volume, scope: 'brand' };
        await expect(
            service.create(ctx, { contractId, ...brand, brandManufacturerId: 'nope' }),
        ).rejects.toThrow(/Unknown manufacturer/);
        await expect(
            service.create(ctx, { contractId, ...brand, brandManufacturerId: 'brand-off' }),
        ).rejects.toThrow(/Unknown manufacturer/);
        await expect(
            service.create(ctx, {
                contractId,
                ...volume,
                scope: 'category',
                productCategoryId: 'x',
            }),
        ).rejects.toThrow(/Unknown product category/);
        await service.create(ctx, { contractId, ...brand, brandManufacturerId: 'brand-1' });
        await service.create(ctx, {
            contractId,
            ...volume,
            scope: 'category',
            productCategoryId: 'cat-1',
        });
        expect(await rows()).toHaveLength(2);
    });

    it('refuses a hidden contract, a read-only counterparty and a terminated contract', async () => {
        h.flags.visible = false;
        await expect(service.create(ctx, { contractId, ...volume })).rejects.toThrow(/not found/);
        h.flags.visible = true;
        h.flags.writable = false;
        await expect(service.create(ctx, { contractId, ...volume })).rejects.toThrow();
        h.flags.writable = true;
        await h.edits.update(ctx, { id: contractId, isActive: false, reason: 'ended' });
        await expect(service.create(ctx, { contractId, ...volume })).rejects.toThrow(/terminated/);
        expect(await rows()).toHaveLength(0);
    });

    it('caps the commitments of one contract, also under concurrent creates', async () => {
        await Promise.allSettled(
            Array.from({ length: 45 }, () => service.create(ctx, { contractId, ...volume })),
        );
        expect(await rows()).toHaveLength(40);
    });
});

describe('updating and deactivating', () => {
    it('writes one amendment with exactly the changed fields', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await service.update(ctx, {
            id: created.id,
            target: '1500.5',
            mode: 'enforced',
            reason: 'raised',
        });
        const list = await amendments();
        expect(list).toHaveLength(2);
        expect(list[1].afterValues).toEqual({
            [`commitment.${created.number}.target`]: '1500.500',
            [`commitment.${created.number}.mode`]: 'enforced',
        });
        expect(list[1].beforeValues[`commitment.${created.number}.mode`]).toBe('target');
    });

    it('writes nothing for an update that changes nothing', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await service.update(ctx, { id: created.id, target: '1000.00' });
        expect(await amendments()).toHaveLength(1);
    });

    it('deactivation keeps the row and records the amendment', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await service.update(ctx, { id: created.id, isActive: false, reason: 'dropped' });
        expect((await rows())[0].isActive).toBe(false);
        expect((await amendments())[1].afterValues).toEqual({
            [`commitment.${created.number}.isActive`]: false,
        });
    });

    it('keeps the period inside the contract term and clears it with both ends null', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await expect(
            service.update(ctx, {
                id: created.id,
                validFrom: '2025-12-01',
                validTo: '2026-03-01',
                reason: 'r',
            }),
        ).rejects.toThrow(/inside the contract term/);
        await service.update(ctx, {
            id: created.id,
            validFrom: '2026-02-01',
            validTo: '2026-03-01',
            reason: 'r',
        });
        await service.update(ctx, { id: created.id, validFrom: null, validTo: null, reason: 'r' });
        expect(await rows()).toMatchObject([{ validFrom: null, validTo: null }]);
    });

    it('serializes concurrent updates: every change lands once with its own amendment', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await Promise.all(
            [1, 2, 3, 4, 5].map(n =>
                service.update(ctx, { id: created.id, target: String(n * 100), reason: `r${n}` }),
            ),
        );
        const list = await amendments();
        expect(list).toHaveLength(6);
        const chain = list.slice(1).map(a => Object.values(a.beforeValues)[0]);
        expect(new Set(chain).size).toBe(5);
        const last = list[5];
        expect((await rows())[0].target).toBe(`${Object.values(last.afterValues)[0]}`);
    });

    it('refuses a refused-reason update without changing the row', async () => {
        const created = await service.create(ctx, { contractId, ...volume });
        await expect(service.update(ctx, { id: created.id, target: '5' })).rejects.toThrow(
            /reason is required/,
        );
        expect((await rows())[0].target).toBe('1000.000');
    });
});
