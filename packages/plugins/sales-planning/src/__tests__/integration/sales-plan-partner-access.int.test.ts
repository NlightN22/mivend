import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { SalesPlanNamesService } from '../../sales-plan-names.service';
import { SalesPlanPartnerAccessService } from '../../sales-plan-partner-access.service';
import { SalesPlanSubjectsService } from '../../sales-plan-subjects.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a partner reaches a plan (guard, names, picker) only inside the caller's partner scope.
let f: CompositionFixture;
let scope: { all: boolean; administratorIds: string[] };
let access: SalesPlanPartnerAccessService;
let subjects: SalesPlanSubjectsService;
let names: SalesPlanNamesService;
let own: string;
let foreign: string;
let retired: string;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_partner_access');
    const scopes = { resolve: async () => scope } as never;
    access = new SalesPlanPartnerAccessService(f.connection, scopes);
    subjects = new SalesPlanSubjectsService(f.connection, scopes);
    names = new SalesPlanNamesService(f.connection, access);
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`DELETE FROM partner_territory_member`);
    scope = { all: false, administratorIds: ['7'] };
    [own, foreign] = [await f.partnerUuid(1), await f.partnerUuid(2)];
    await f.dataSource.query(
        `UPDATE partner SET name = 'Own partner', "responsibleAdministratorId" = '7' WHERE uuid = $1`,
        [own],
    );
    await f.dataSource.query(
        `UPDATE partner SET name = 'Foreign partner', "responsibleAdministratorId" = '8' WHERE uuid = $1`,
        [foreign],
    );
    const [row] = await f.dataSource.query(
        `INSERT INTO partner (uuid, number, name, status, "responsibleAdministratorId", "retiredIntoPartnerId")
         VALUES (gen_random_uuid(), '9', 'Retired own', 'inactive', '7', 1) RETURNING uuid`,
    );
    retired = row.uuid;
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner access of plan lines', () => {
    it('lets a caller reach the partners of the own scope and refuses any other one, a missing one too', async () => {
        await expect(access.assertVisible(f.ctx, [own])).resolves.toBeUndefined();
        await expect(access.assertVisible(f.ctx, [own, foreign])).rejects.toThrow();
        await expect(
            access.assertVisible(f.ctx, ['00000000-0000-4000-8000-0000000000ff']),
        ).rejects.toThrow();
        await expect(access.assertVisible(f.ctx, [])).resolves.toBeUndefined();
    });

    it('lets the whole-company scope reach every partner and an empty scope none', async () => {
        scope = { all: true, administratorIds: [] };
        await expect(access.assertVisible(f.ctx, [own, foreign])).resolves.toBeUndefined();
        scope = { all: false, administratorIds: [] };
        await expect(access.assertVisible(f.ctx, [own])).rejects.toThrow();
        expect((await names.subjects(f.ctx, [{ kind: 'partner', subjectId: own }])).size).toBe(0);
    });

    it('names only the partners of the own scope, other lines are left unnamed', async () => {
        const found = await names.subjects(f.ctx, [
            { kind: 'partner', subjectId: own },
            { kind: 'partner', subjectId: foreign },
        ]);
        expect([...found]).toEqual([[`partner:${own}`, 'Own partner']]);
    });

    it('builds the SQL gate of a partner alias from the scope', async () => {
        expect(await access.visibleSql(f.ctx, 'p')).toEqual({
            sql: 'p."responsibleAdministratorId" = ANY(:partnerScopeIds)',
            params: { partnerScopeIds: ['7'] },
        });
        scope = { all: true, administratorIds: [] };
        expect(await access.visibleSql(f.ctx, 'p')).toBeNull();
        scope = { all: false, administratorIds: [] };
        expect((await access.visibleSql(f.ctx, 'p'))?.sql).toBe('false');
    });
});

describe('picker for partner lines', () => {
    it('offers the active partners of the own scope with the uuid a line stores, never a retired or foreign one', async () => {
        const options = await subjects.options(f.ctx, 'partner', null, 100);
        expect(options).toEqual([{ subjectId: own, name: 'Own partner' }]);
        expect(options.map(o => o.subjectId)).not.toContain(retired);
    });

    it('searches by name or number, escapes the term and caps the take', async () => {
        expect(await subjects.options(f.ctx, 'partner', 'own', 5)).toHaveLength(1);
        expect(await subjects.options(f.ctx, 'partner', "%' OR 1=1 --", 5)).toEqual([]);
        scope = { all: true, administratorIds: [] };
        expect(await subjects.options(f.ctx, 'partner', null, 100)).toHaveLength(2);
        const [{ number }] = await f.dataSource.query(
            'SELECT number FROM partner WHERE uuid = $1',
            [foreign],
        );
        expect((await subjects.options(f.ctx, 'partner', number, 5)).map(o => o.subjectId)).toEqual(
            [foreign],
        );
    });

    it('refuses the other kinds', async () => {
        for (const kind of ['department', 'head', 'manager'] as const) {
            await expect(subjects.options(f.ctx, kind, null, 5)).rejects.toThrow();
        }
    });
});
