import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import { TestContract, TestContractAmendment } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

const ctx = testRequestContext;
let h: Harness;
let id: string;

const amendments = (): Promise<TestContractAmendment[]> =>
    h.dataSource.getRepository(TestContractAmendment).find({ order: { id: 'ASC' } });
const row = (): Promise<TestContract> =>
    h.dataSource.getRepository(TestContract).findOneByOrFail({ id: Number(id) });

beforeAll(async () => {
    h = await createHarness('contract_renewal');
});

beforeEach(async () => {
    await h.dataSource.query('TRUNCATE contract, contract_amendment RESTART IDENTITY');
    h.flags.visible = true;
    h.flags.writable = true;
    id = String((await h.edits.create(ctx, baseInput)).id);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('renew', () => {
    it('extends validTo, keeps validFrom, bumps the version and writes one extension amendment', async () => {
        const { contract, amendment } = await h.renewal.renew(ctx, id, { termMonths: 12 });
        expect(contract.validTo).toBe('2027-12-31');
        expect(await row()).toMatchObject({
            validFrom: '2026-01-10',
            validTo: '2027-12-31',
            version: 2,
        });
        expect(amendment).toMatchObject({
            type: 'extension',
            effectiveFrom: '2027-01-01',
            beforeValues: { validTo: '2026-12-31' },
            afterValues: { validTo: '2027-12-31' },
            reason: null,
            batchUuid: null,
        });
        expect(await amendments()).toHaveLength(1);
    });

    it('renews an expired contract from the day after its old end', async () => {
        await h.dataSource.query(
            `UPDATE contract SET "validFrom" = '2024-01-01', "validTo" = '2024-12-31'`,
        );
        await h.renewal.renew(ctx, id, { validTo: '2025-12-31' });
        expect((await amendments())[0]).toMatchObject({ effectiveFrom: '2025-01-01' });
    });

    it.each([
        [
            'a terminated contract',
            async () => h.dataSource.query(`UPDATE contract SET "isActive" = false`),
            { termMonths: 6 },
            /terminated/,
        ],
        [
            'an end not after the current one',
            async () => undefined,
            { validTo: '2026-12-31' },
            /after the current/,
        ],
        ['a term over the maximum', async () => undefined, { termMonths: 13 }, /maximum/],
        ['a missing choice', async () => undefined, {}, /either the number of months/],
    ])('refuses %s and writes nothing', async (_name, prepare, request, message) => {
        await prepare();
        await expect(h.renewal.renew(ctx, id, request)).rejects.toThrow(message);
        expect(await amendments()).toHaveLength(0);
        expect((await row()).version).toBe(1);
    });

    it('answers a hidden contract as not found and refuses one outside the write scope', async () => {
        h.flags.visible = false;
        await expect(h.renewal.renew(ctx, id, { termMonths: 6 })).rejects.toThrow(/not found/);
        h.flags.visible = true;
        h.flags.writable = false;
        await expect(h.renewal.renew(ctx, id, { termMonths: 6 })).rejects.toThrow();
        expect(await amendments()).toHaveLength(0);
    });

    it('chains two concurrent renewals with distinct versions and two correct amendments', async () => {
        await Promise.all([
            h.renewal.renew(ctx, id, { termMonths: 12 }),
            h.renewal.renew(ctx, id, { termMonths: 12 }),
        ]);
        const list = await amendments();
        expect(list.map(a => a.afterValues.validTo).sort()).toEqual(['2027-12-31', '2028-12-31']);
        const [first, second] = [...list].sort((a, b) =>
            String(a.afterValues.validTo).localeCompare(String(b.afterValues.validTo)),
        );
        expect(second.beforeValues.validTo).toBe(first.afterValues.validTo);
        expect(await row()).toMatchObject({ version: 3, validTo: '2028-12-31' });
    });

    it('refuses the second of two concurrent renewals to the same date, never losing an update', async () => {
        const results = await Promise.allSettled([
            h.renewal.renew(ctx, id, { validTo: '2027-06-30' }),
            h.renewal.renew(ctx, id, { validTo: '2027-06-30' }),
        ]);
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect(await amendments()).toHaveLength(1);
        expect((await row()).version).toBe(2);
    });

    it('writes one amendment per batch and contract however often the batch repeats', async () => {
        const batch = '11111111-1111-4111-8111-111111111111';
        await h.renewal.renew(ctx, id, { termMonths: 6 }, batch);
        await expect(h.renewal.renew(ctx, id, { termMonths: 6 }, batch)).rejects.toThrow(
            /Already renewed/,
        );
        const list = await amendments();
        expect(list).toHaveLength(1);
        expect(list[0].batchUuid).toBe(batch);
    });
});
