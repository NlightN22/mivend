import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerCreditTermGapWorklistService } from '../../partner-credit-term-gap-worklist.service';
import { creditKit } from './credit-init-kit';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the SQL twin of the gap rules, the partner scope and the bounded, bound-value list query.
let f: PartnerFixture;
let worklist: PartnerCreditTermGapWorklistService;
const kit = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_credit_term_gap');
    worklist = new PartnerCreditTermGapWorklistService(
        f.connection,
        f.scopes,
        f.counterpartyService,
    );
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const withFigures = async (
    name: string,
    limit: string | null,
    term: number | null,
): Promise<{ counterpartyId: number; partnerId: number }> => {
    const made = await kit.bare(name);
    await kit.sql(
        'UPDATE partner SET "creditLimitAmount" = $2, "creditTermDays" = $3 WHERE id = $1',
        [made.partnerId, limit, term],
    );
    return made;
};
const list = async (
    args: Parameters<PartnerCreditTermGapWorklistService['list']>[1] = {},
): Promise<Array<{ gapCode: string; partnerId: number; contractNumber: string | null }>> =>
    (await worklist.list(f.ctx, args)).items;
const codes = async (): Promise<string[]> => (await list()).map(r => r.gapCode).sort();

describe('credit term gaps', () => {
    it('finds each gap kind with its figures', async () => {
        const a = await withFigures('Alpha', '1000', 30);
        await kit.contract(a.counterpartyId, { debtDaysLimit: null }, false);
        const b = await withFigures('Beta', '1000', 30);
        await kit.contract(b.counterpartyId, { debtDaysLimit: 20 }, true);
        await kit.sql('UPDATE counterparty SET "paymentDelayDays" = 10 WHERE id = $1', [
            b.counterpartyId,
        ]);
        const c = await withFigures('Gamma', '1000', 15);
        await kit.contract(c.counterpartyId, { debtDaysLimit: 20 }, false);
        const d = await withFigures('Delta', '1000', 30);
        await kit.contract(d.counterpartyId, { creditLimit: '0', debtDaysLimit: 0 });
        const result = await worklist.list(f.ctx, {});
        expect(result.totalItems).toBe(5);
        expect(await codes()).toEqual([
            'days-empty',
            'days-empty',
            'days-over-partner',
            'main-over-counterparty',
            'no-distribution',
        ]);
        const main = result.items.find(r => r.gapCode === 'main-over-counterparty')!;
        expect(main).toMatchObject({
            partnerId: b.partnerId,
            counterpartyId: b.counterpartyId,
            contractDays: 20,
            counterpartyDays: 10,
            partnerDays: 30,
            responsibleName: expect.any(String),
        });
        const none = result.items.find(r => r.gapCode === 'no-distribution')!;
        expect(none).toMatchObject({
            partnerId: d.partnerId,
            contractId: null,
            contractDays: null,
        });
    });

    it('lists a partner with no contract once as no-distribution and ignores zero or empty limits', async () => {
        await withFigures('NoContracts', '500', null);
        const zero = await withFigures('Zero', '0', 30);
        const empty = await withFigures('Empty', null, 30);
        await kit.contract(zero.counterpartyId, { debtDaysLimit: null });
        await kit.contract(empty.counterpartyId, { debtDaysLimit: null });
        expect(await codes()).toEqual(['no-distribution']);
    });

    it('ignores inactive, finished and non-credit contracts and inactive or retired partners', async () => {
        await kit.sql(
            `INSERT INTO contract_type_setting (uuid, code, "nonCredit") VALUES (gen_random_uuid(), 'cash', true)`,
        );
        const a = await withFigures('Ignored', '1000', 30);
        await kit.contract(a.counterpartyId, { isActive: false, debtDaysLimit: null });
        await kit.contract(a.counterpartyId, {
            finishedOn: new Date().toISOString(),
            debtDaysLimit: null,
        });
        await kit.contract(a.counterpartyId, { contractType: 'cash', debtDaysLimit: null });
        await kit.contract(a.counterpartyId, { debtDaysLimit: 5 });
        expect(await codes()).toEqual([]);
        const off = await withFigures('Off', '1000', 30);
        await kit.contract(off.counterpartyId, { debtDaysLimit: null });
        await kit.sql(`UPDATE partner SET status = 'inactive' WHERE id = $1`, [off.partnerId]);
        expect(await codes()).toEqual([]);
    });

    it('lists only partners in the caller scope and gives no-distribution to a whole-company caller only', async () => {
        const mine = await withFigures('Mine', '1000', 30);
        await kit.contract(mine.counterpartyId, { debtDaysLimit: null });
        const other = await withFigures('Other', '1000', 30);
        await kit.contract(other.counterpartyId, { debtDaysLimit: null });
        await setOwner(f.dataSource, other.partnerId, '2');
        await withFigures('Bare', '1000', 30);
        f.state.scope = { kind: 'manager', administratorId: 1 };
        expect((await list()).map(r => [r.partnerId, r.gapCode])).toEqual([
            [mine.partnerId, 'days-empty'],
        ]);
        f.state.scope = { kind: 'manager' };
        expect(await list()).toEqual([]);
        f.state.scope = { kind: 'all' };
        expect(await list()).toHaveLength(3);
        f.state.hiddenCounterparties = [other.counterpartyId];
        expect((await list()).map(r => r.partnerId)).not.toContain(other.partnerId);
    });

    it('filters by gap code, partner, manager and text, sorts, pages and counts only', async () => {
        const rowsOf = async (n: number): Promise<number[]> => {
            const made: number[] = [];
            for (let i = 0; i < n; i++) {
                const p = await withFigures(`Bulk ${String(i).padStart(2, '0')}`, '1000', 30);
                await kit.contract(p.counterpartyId, { debtDaysLimit: null });
                made.push(p.partnerId);
            }
            return made;
        };
        const ids = await rowsOf(55);
        await setOwner(f.dataSource, ids[3], '2');
        expect((await worklist.list(f.ctx, { take: 0 })).items).toEqual([]);
        expect((await worklist.list(f.ctx, { take: 0 })).totalItems).toBe(55);
        expect(await list({ take: 500 })).toHaveLength(50);
        expect(await list({ skip: 50 })).toHaveLength(5);
        const asc = await list({ take: 3 });
        expect(asc.map(r => r.partnerId)).toEqual(ids.slice(0, 3));
        const desc = await list({ take: 1, sort: { name: 'DESC' } });
        expect(desc[0].partnerId).toBe(ids[54]);
        expect(await list({ filter: { gapCode: { eq: 'no-distribution' } } })).toEqual([]);
        expect(
            await list({ filter: { partnerId: { in: [String(ids[0]), String(ids[1])] } } }),
        ).toHaveLength(2);
        expect(await list({ filter: { responsibleId: { eq: '2' } } })).toHaveLength(1);
        expect(await list({ filter: { name: { contains: 'bulk 07' } } })).toHaveLength(1);
    });

    it('treats hostile input as a bound value', async () => {
        const p = await withFigures("Quote'; DROP TABLE partner; --", '1000', 30);
        await kit.contract(p.counterpartyId, { debtDaysLimit: null });
        const hostile = "' OR 1=1; --";
        expect(await list({ filter: { name: { contains: hostile } } })).toEqual([]);
        expect(await list({ filter: { gapCode: { eq: hostile } } })).toEqual([]);
        expect(await list({ filter: { name: { contains: '%' } } })).toEqual([]);
        expect(await list({ filter: { name: { contains: 'DROP TABLE' } } })).toHaveLength(1);
        await expect(
            list({ sort: { 'name; DROP TABLE partner': 'ASC' } as never }),
        ).rejects.toThrow();
        expect(await kit.sql('SELECT 1 FROM partner')).toHaveLength(1);
    });
});
