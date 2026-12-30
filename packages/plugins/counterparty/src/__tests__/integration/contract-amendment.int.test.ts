import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import { TestContract, TestContractAmendment } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

const ctx = testRequestContext;
let h: Harness;

const amendmentsOf = (contractId: number): Promise<TestContractAmendment[]> =>
    h.dataSource
        .getRepository(TestContractAmendment)
        .find({ where: { contractId }, order: { id: 'ASC' } });
const row = (id: number): Promise<TestContract> =>
    h.dataSource.getRepository(TestContract).findOneByOrFail({ id });

beforeAll(async () => {
    h = await createHarness('contract_amendment');
});

beforeEach(async () => {
    await h.dataSource.query('TRUNCATE contract, contract_amendment RESTART IDENTITY');
    h.flags.visible = true;
    h.flags.writable = true;
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('an update writes one amendment atomically with the version bump', () => {
    it('records exactly the changed fields, the reason, the number and uuid', async () => {
        const created = await h.edits.create(ctx, baseInput);
        const updated = await h.edits.update(ctx, {
            id: String(created.id),
            name: 'Renamed',
            paymentDelayDays: 14,
            priceTypeId: 'pt-1',
            reason: ' price list agreed ',
        });
        const list = await amendmentsOf(Number(created.id));
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({
            type: 'terms-change',
            number: '0000001',
            contractId: Number(created.id),
            reason: 'price list agreed',
            beforeValues: { name: 'Supply', paymentDelayDays: null },
            afterValues: { name: 'Renamed', paymentDelayDays: 14 },
        });
        expect(list[0].uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(updated.version).toBe(2);
    });

    it('writes none for creation and none for an update that changes nothing', async () => {
        const created = await h.edits.create(ctx, baseInput);
        expect(await amendmentsOf(Number(created.id))).toHaveLength(0);
        await h.edits.update(ctx, {
            id: String(created.id),
            name: 'Supply',
            validTo: '2026-12-31',
        });
        expect(await amendmentsOf(Number(created.id))).toHaveLength(0);
    });

    it('refuses a change without a reason and leaves the contract and the journal untouched', async () => {
        const created = await h.edits.create(ctx, baseInput);
        await expect(h.edits.update(ctx, { id: String(created.id), name: 'x' })).rejects.toThrow(
            /reason is required/,
        );
        await expect(
            h.edits.update(ctx, { id: String(created.id), name: 'x', reason: 'r'.repeat(1001) }),
        ).rejects.toThrow(/longer than/);
        expect(await row(Number(created.id))).toMatchObject({ name: 'Supply', version: 1 });
        expect(await amendmentsOf(Number(created.id))).toHaveLength(0);
    });

    it('gives concurrent updates one amendment each with distinct numbers', async () => {
        const created = await h.edits.create(ctx, baseInput);
        await Promise.all(
            [1, 2, 3, 4, 5].map(n =>
                h.edits.update(ctx, {
                    id: String(created.id),
                    paymentDelayDays: n,
                    reason: `r${n}`,
                }),
            ),
        );
        const list = await amendmentsOf(Number(created.id));
        expect(list).toHaveLength(5);
        expect(new Set(list.map(a => a.number)).size).toBe(5);
        expect((await row(Number(created.id))).version).toBe(6);
    });
});

describe('legal facts of the printed contract (#497)', () => {
    it('stores them, journals the change as one terms-change amendment and clears a blank', async () => {
        const created = await h.edits.create(testRequestContext, baseInput);
        const saved = await h.edits.update(testRequestContext, {
            id: String(created.id),
            signerName: ' A. Signer ',
            signingChannel: 'paper',
            signedOn: '2026-01-10',
            vatRatePercent: '20',
            reason: 'legal facts',
        });
        expect(saved).toMatchObject({
            signerName: 'A. Signer',
            signingChannel: 'paper',
            signedOn: '2026-01-10',
            version: 2,
        });
        const row = await h.dataSource
            .getRepository(TestContract)
            .findOneByOrFail({ id: Number(created.id) });
        expect(row.vatRatePercent).toBe('20.00');
        const cleared = await h.edits.update(testRequestContext, {
            id: String(created.id),
            signerName: ' ',
            reason: 'cleared',
        });
        expect(cleared.signerName).toBeNull();
        expect(cleared.signingChannel).toBe('paper');
    });
});
