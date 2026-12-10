import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { hasValidTaxId } from '../../partner-population';
import { PartnerTaxIdWorklistService } from '../../partner-tax-id-worklist.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the worklist is the population's skip rule as SQL, inside the caller's counterparty scope.
let f: PartnerFixture;
let worklist: PartnerTaxIdWorklistService;

const SAMPLES: Array<string | null> = [
    null,
    '',
    '   ',
    '-',
    '12345',
    '77000011112',
    '1111111111',
    '000000000000',
    '7700001111',
    ' 770000111122 ',
    '77-00001111',
    '77 00 00 11 11',
    'abcdefghij',
];

const list = (
    args: { filter?: object; take?: number; skip?: number } = {},
): ReturnType<PartnerTaxIdWorklistService['list']> =>
    worklist.list(f.ctx, args as Parameters<PartnerTaxIdWorklistService['list']>[1]);
const setInn = (id: number, inn: string | null): Promise<unknown> =>
    f.dataSource.query('UPDATE counterparty SET inn = $2 WHERE id = $1', [id, inn]);

beforeAll(async () => {
    f = await createPartnerFixture('partners_taxid_worklist');
    worklist = new PartnerTaxIdWorklistService(f.counterpartyService);
    await f.dataSource.query(
        `CREATE TABLE IF NOT EXISTS "erp_user" ("erpId" varchar, "fullName" varchar)`,
    );
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "erp_user"');
    await f.dataSource
        .query(`INSERT INTO counterparty_group_erp ("erpId", "name", "parentId") VALUES
        ('top', 'Top group', NULL), ('leaf', 'Leaf group', 'top'), ('sibling', 'Sibling group', NULL)`);
});
afterAll(async () => {
    await f.dataSource.query('DROP TABLE IF EXISTS "erp_user"');
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('counterparties without a valid tax id', () => {
    it('lists exactly what the population predicate rejects, with the reason', async () => {
        const ids = new Map<number, string | null>();
        for (const [i, inn] of SAMPLES.entries()) {
            const id = await f.counterparty(`Org ${String(i).padStart(2, '0')}`);
            await setInn(id, inn);
            ids.set(id, inn);
        }
        const result = await list();
        const expected = [...ids].filter(([, inn]) => !hasValidTaxId(inn)).map(([id]) => id);
        expect(result.items.map(i => i.counterpartyId)).toEqual(expected);
        expect(result.totalItems).toBe(expected.length);
        const byInn = new Map(result.items.map(i => [i.taxId, i.reason]));
        expect(byInn.get('')).toBe('EMPTY');
        expect(byInn.get('12345')).toBe('WRONG_LENGTH');
        expect(byInn.get('1111111111')).toBe('REPEATED_DIGIT');
        expect(result.items.find(i => i.taxId === '   ')?.reason).toBe('EMPTY');
    });

    it('shows the group name and the manager name, falling back to the stored codes', async () => {
        const a = await f.counterparty('Alpha');
        const b = await f.counterparty('Beta');
        await setInn(a, '');
        await setInn(b, '');
        await f.dataSource.query(
            `UPDATE counterparty SET "erpGroupLabel" = 'leaf', "managerErpId" = 'm-1' WHERE id = $1`,
            [a],
        );
        await f.dataSource.query(
            `UPDATE counterparty SET "erpGroupLabel" = 'unknown-group', "managerErpId" = 'm-2' WHERE id = $1`,
            [b],
        );
        await f.dataSource.query(
            `INSERT INTO erp_user ("erpId", "fullName") VALUES ('m-1', 'Manager One')`,
        );
        const [first, second] = (await list()).items;
        expect(first).toMatchObject({
            name: 'Alpha',
            groupName: 'Leaf group',
            managerName: 'Manager One',
        });
        expect(second).toMatchObject({ groupName: 'unknown-group', managerName: 'm-2' });
    });

    it('takes a group with all its subgroups and nothing from a sibling group', async () => {
        const make = async (name: string, group: string): Promise<number> => {
            const id = await f.counterparty(name);
            await setInn(id, null);
            await f.dataSource.query(`UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1`, [
                id,
                group,
            ]);
            return id;
        };
        const top = await make('In top', 'top');
        const leaf = await make('In leaf', 'leaf');
        await make('In sibling', 'sibling');
        const grouped = await list({ filter: { shortName: { inGroup: ['top'] } } });
        expect(grouped.items.map(i => i.counterpartyId).sort()).toEqual([top, leaf].sort());
        expect(grouped.totalItems).toBe(2);
        expect((await list()).totalItems).toBe(3);
    });

    it('never lists a counterparty outside the caller scope', async () => {
        const seen = await f.counterparty('Seen');
        const hidden = await f.counterparty('Hidden');
        await setInn(seen, null);
        await setInn(hidden, null);
        f.state.hiddenCounterparties = [hidden];
        const result = await list();
        expect(result.items.map(i => i.counterpartyId)).toEqual([seen]);
        expect(result.totalItems).toBe(1);
    });

    it('caps a page at 50, reports the full total and pages by skip', async () => {
        await f.counterparty('Template');
        await f.bulkCounterparties(55, '');
        const first = await list({ take: 500 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBe(55);
        const second = await list({ take: 50, skip: 50 });
        expect(second.items).toHaveLength(5);
        expect(new Set([...first.items, ...second.items].map(i => i.counterpartyId)).size).toBe(55);
        expect((await list({ take: 0 })).items).toEqual([]);
    });

    it('treats hostile filter text as data and writes nothing', async () => {
        const id = await f.counterparty("O'Brien; DROP TABLE counterparty; --");
        await setInn(id, null);
        const before = await f.dataSource.query('SELECT count(*)::int AS n FROM counterparty');
        const hit = await list({
            filter: { shortName: { contains: "O'Brien; DROP TABLE counterparty; --" } },
        });
        expect(hit.totalItems).toBe(1);
        const miss = await list({ filter: { shortName: { contains: "x' OR '1'='1" } } });
        expect(miss.totalItems).toBe(0);
        expect(await f.dataSource.query('SELECT count(*)::int AS n FROM counterparty')).toEqual(
            before,
        );
    });
});
