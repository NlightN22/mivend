import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext, withAggregateLock } from 'shared';

import { ContractCloserService } from '../../contract-closer.service';
import { ContractDependentRegistry } from '../../contract-dependent.registry';
import { ContractService } from '../../contract.service';
import { ContractCommitment } from '../../entities/contract-commitment.entity';
import { TestContract } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

@Entity('contract_commitment')
class TestCommitment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'date', nullable: true }) closedOn!: string | null;
}

// Only the columns the open-movement SQL reads.
const TABLES = [
    `CREATE TABLE settlement_balance ("contractId" varchar, "contractErpId" varchar, "isDeleted" boolean DEFAULT false, "closingBalance" bigint)`,
    `CREATE TABLE settlement_document (id int, "isDeleted" boolean DEFAULT false)`,
    `CREATE TABLE settlement_document_entry ("documentId" int, "contractId" varchar, "contractErpId" varchar, currency varchar, "amountMinor" bigint)`,
    `CREATE TABLE "order" ("customFieldsSelectedcontractid" varchar, "orderPlacedAt" timestamptz, state varchar)`,
    `CREATE TABLE erp_sales_document ("contractId" varchar, posted boolean, "deletionMarked" boolean)`,
];
const AFTER_END = '2027-02-01';
const ctx = testRequestContext;
let h: Harness;
let closer: ContractCloserService;
let dependents: ContractDependentRegistry;
let dependentOpen: boolean | 'fail';
let id: number;

const sql = (query: string): Promise<unknown> => h.dataSource.query(query);
const contract = (): Promise<TestContract> =>
    h.dataSource.getRepository(TestContract).findOneByOrFail({ id });
const commitment = (): Promise<TestCommitment> =>
    h.dataSource.getRepository(TestCommitment).findOneByOrFail({ contractId: id });

beforeAll(async () => {
    h = await createHarness(
        'contract_closer',
        [TestCommitment],
        [[ContractCommitment, TestCommitment]],
    );
    for (const table of TABLES) await sql(table);
    dependents = new ContractDependentRegistry();
    dependents.register({
        reason: 'open-rebate-agreement',
        isOpen: async () => {
            if (dependentOpen === 'fail') throw new Error('dependent failed');
            return dependentOpen;
        },
    });
    closer = new ContractCloserService(h.connection, dependents);
});

beforeEach(async () => {
    await sql(`TRUNCATE contract, contract_amendment, contract_commitment, settlement_balance,
        settlement_document, settlement_document_entry, "order", erp_sales_document RESTART IDENTITY`);
    dependentOpen = false;
    h.flags.visible = true;
    h.flags.writable = true;
    id = Number((await h.edits.create(ctx, baseInput)).id);
    await sql(`UPDATE contract SET "erpId" = 'erp-1'`);
    await sql(`INSERT INTO contract_commitment ("contractId") VALUES (${id})`);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('closing an ended contract', () => {
    it('closes the commitments and finishes the contract with the end date, keeping the rows', async () => {
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ finished: 1 });
        expect(await contract()).toMatchObject({
            finishedOn: '2026-12-31',
            isActive: true,
            version: 1,
            closeBlockers: null,
        });
        expect(await commitment()).toMatchObject({ closedOn: '2026-12-31', isActive: true });
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ finished: 0 });
    });

    it.each<[string, string, string]>([
        [
            'a reconciled balance',
            `INSERT INTO settlement_balance VALUES ('1', 'erp-1', false, -5)`,
            'open-debt',
        ],
        [
            'documents without a balance',
            `WITH d AS (INSERT INTO settlement_document VALUES (1) RETURNING id)
             INSERT INTO settlement_document_entry SELECT id, NULL, 'erp-1', 'RUB', 100 FROM d`,
            'open-debt',
        ],
        [
            'an order still in work',
            `INSERT INTO "order" VALUES ('erp-1', now(), 'PaymentSettled')`,
            'open-documents',
        ],
        [
            'an unposted sales document',
            `INSERT INTO erp_sales_document VALUES ('erp-1', false, false)`,
            'open-documents',
        ],
    ])('stays open with %s', async (_name, insert, reason) => {
        await sql(insert);
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ blocked: 1 });
        expect(await contract()).toMatchObject({ finishedOn: null, closeBlockers: [reason] });
        expect((await commitment()).closedOn).toBeNull();
        await expect(closer.blocked(ctx, { today: AFTER_END })).resolves.toEqual([
            { contractId: id, reasons: [reason] },
        ]);
    });

    it('closes when the movements are settled or finished', async () => {
        await sql(`INSERT INTO settlement_balance VALUES ('1', 'erp-1', false, 0)`);
        await sql(`INSERT INTO "order" VALUES ('erp-1', now(), 'Delivered')`);
        await sql(`INSERT INTO "order" VALUES ('erp-1', NULL, 'AddingItems')`);
        await sql(`INSERT INTO erp_sales_document VALUES ('erp-1', true, false)`);
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ finished: 1 });
    });

    it('writes nothing when a step fails after the check', async () => {
        dependentOpen = 'fail';
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ failed: 1 });
        dependentOpen = false;
        await sql(`ALTER TABLE contract ADD CONSTRAINT no_finish CHECK ("finishedOn" IS NULL)`);
        await expect(closer.close(ctx, id, AFTER_END)).rejects.toThrow(/no_finish/);
        expect((await commitment()).closedOn).toBeNull();
        await sql(`ALTER TABLE contract DROP CONSTRAINT no_finish`);
    });

    it('leaves an automatic renewal and a running term alone', async () => {
        await expect(closer.run(ctx, '2026-12-31')).resolves.toMatchObject({ finished: 0 });
        await sql(`UPDATE contract SET "autoRenewal" = true`);
        await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ finished: 0 });
    });

    it('waits for a renewal holding the contract lock and re-reads under it', async () => {
        let release = (): void => undefined;
        const gate = new Promise<void>(resolve => (release = resolve));
        let locked = (): void => undefined;
        const holding = new Promise<void>(resolve => (locked = resolve));
        const renewal = withAggregateLock(h.connection, ctx, `contract:${id}`, async tx => {
            await h.renewal.renew(tx, String(id), { termMonths: 12 });
            locked();
            await gate;
        });
        await holding;
        const closing = closer.close(ctx, id, AFTER_END);
        setTimeout(release, 200);
        await expect(closing).resolves.toBe('skipped');
        await renewal;
        expect(await contract()).toMatchObject({ validTo: '2027-12-31', finishedOn: null });
    });

    it('refuses a renewal that arrives after the closer finished the contract', async () => {
        await expect(closer.close(ctx, id, AFTER_END)).resolves.toBe('finished');
        await expect(h.renewal.renew(ctx, String(id), { termMonths: 12 })).rejects.toThrow();
        expect((await contract()).validTo).toBe('2026-12-31');
    });

    it('leaves exactly one winner when a renewal and the closer race', async () => {
        const [closed, renewed] = await Promise.allSettled([
            closer.close(ctx, id, AFTER_END),
            new Promise(resolve => setTimeout(resolve, 100)).then(() =>
                h.renewal.renew(ctx, String(id), { termMonths: 12 }),
            ),
        ]);
        const row = await contract();
        if (renewed.status === 'rejected') {
            expect(closed).toMatchObject({ value: 'finished' });
            expect(row.validTo).toBe('2026-12-31');
        } else {
            expect(closed).toMatchObject({ value: 'skipped' });
            expect(row).toMatchObject({ validTo: '2027-12-31', finishedOn: null });
        }
    });

    describe('reopening', () => {
        const extend = (): Promise<unknown> => sql(`UPDATE contract SET "validTo" = '2099-12-31'`);

        beforeEach(async () => {
            await closer.run(ctx, AFTER_END);
        });

        it("undoes the closure when the term runs again, and only the closer's own marks", async () => {
            await sql(`INSERT INTO contract_commitment ("contractId", "isActive", "closedOn")
                VALUES (${id}, false, NULL), (${id}, true, '2025-01-01')`);
            await extend();
            await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({
                reopened: 1,
                finished: 0,
            });
            expect((await contract()).finishedOn).toBeNull();
            const rows = await h.dataSource
                .getRepository(TestCommitment)
                .find({ order: { id: 'ASC' } });
            expect(rows.map(r => [r.isActive, r.closedOn])).toEqual([
                [true, null],
                [false, null],
                [true, '2025-01-01'],
            ]);
            await expect(
                h.renewal.renew(ctx, String(id), { validTo: '2100-06-30' }),
            ).resolves.toBeDefined();
        });

        it('reopens a contract that now renews by itself', async () => {
            await sql(`UPDATE contract SET "autoRenewal" = true`);
            await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ reopened: 1 });
            expect((await commitment()).closedOn).toBeNull();
        });

        it('stays finished while nothing changed', async () => {
            await expect(closer.run(ctx, AFTER_END)).resolves.toMatchObject({ reopened: 0 });
            await expect(closer.reopen(ctx, id, AFTER_END)).resolves.toBe(false);
        });

        it('reopens in the same stream write that finds the term running', async () => {
            await extend();
            const contracts = new ContractService(
                h.connection,
                { write: async () => undefined } as never,
                {} as never,
            );
            await contracts.upsertActiveState(ctx, 'erp-1', {
                name: 'Supply',
                counterpartyId: '7',
                organizationId: 'org-1',
                priceTypeId: 'pt-1',
                isActive: true,
                controlledIndividually: false,
                debtDaysLimit: null,
                contractKind: 'kind-1',
                paymentDelayDays: null,
                contractType: 'type-1',
            });
            expect((await contract()).finishedOn).toBeNull();
            expect((await commitment()).closedOn).toBeNull();
        });

        it('leaves one consistent state when the closer races the reopening', async () => {
            let release = (): void => undefined;
            const gate = new Promise<void>(resolve => (release = resolve));
            let locked = (): void => undefined;
            const holding = new Promise<void>(resolve => (locked = resolve));
            const writer = withAggregateLock(h.connection, ctx, `contract:${id}`, async tx => {
                await h.connection
                    .getRepository(tx, TestContract)
                    .update({ id }, { validTo: '2099-12-31' });
                locked();
                await gate;
            });
            await holding;
            const reopening = closer.reopen(ctx, id, AFTER_END);
            const closing = closer.close(ctx, id, AFTER_END);
            setTimeout(release, 200);
            await expect(reopening).resolves.toBe(true);
            await expect(closing).resolves.toBe('skipped');
            await writer;
            expect((await contract()).finishedOn).toBeNull();
            expect((await commitment()).closedOn).toBeNull();
        });
    });
});
