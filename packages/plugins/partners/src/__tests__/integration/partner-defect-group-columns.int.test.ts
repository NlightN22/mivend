import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerPortalUsersWorklistService } from '../../partner-portal-users-worklist.service';
import { PartnerUnmanagedWorklistService } from '../../partner-unmanaged-worklist.service';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the group column, the group subtree filter and the ERP managers of the worklists.
let f: PartnerFixture;
let unmanaged: PartnerUnmanagedWorklistService;
let portalUsers: PartnerPortalUsersWorklistService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_defect_groups');
    await f.dataSource.query(
        `CREATE TABLE "customer" ("id" serial PRIMARY KEY, "deletedAt" timestamp, "firstName" varchar NOT NULL DEFAULT '',
         "lastName" varchar NOT NULL DEFAULT '', "emailAddress" varchar NOT NULL, "customFieldsCounterpartyid" varchar,
         "customFieldsPortalrole" varchar);
         CREATE TABLE "erp_user" ("erpId" varchar, "fullName" varchar, "administratorId" varchar)`,
    );
    unmanaged = new PartnerUnmanagedWorklistService(f.connection, f.scopes, f.counterpartyService);
    portalUsers = new PartnerPortalUsersWorklistService(f.counterpartyService);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        'TRUNCATE "customer" RESTART IDENTITY; TRUNCATE "erp_user"; TRUNCATE "administrator"; INSERT INTO "administrator" ("id", "firstName") SELECT g, \'Admin \' || g FROM generate_series(1, 1) g',
    );
    await f.dataSource
        .query(`INSERT INTO counterparty_group_erp ("erpId", "name", "parentId") VALUES
        ('top', 'Wholesale', NULL), ('leaf', 'Wholesale east', 'top'), ('sibling', 'Retail', NULL)`);
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const inGroup = (...ids: string[]): object => ({ counterpartyName: { inGroup: ids } });
const notInGroup = (...ids: string[]): object => ({ counterpartyName: { notInGroup: ids } });

const grouped = async (name: string, group: string | null): Promise<number> => {
    const id = await f.counterparty(name);
    await f.dataSource.query(`UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1`, [
        id,
        group,
    ]);
    return id;
};
const partnerWith = async (
    name: string,
    groups: Array<string | null>,
): Promise<{ id: number; counterpartyIds: number[] }> => {
    const ids: number[] = [];
    for (const [i, g] of groups.entries()) ids.push(await grouped(`${name} cp${i}`, g));
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(ids[0]),
        name,
        responsibleAdministratorId: '1',
    });
    const id = Number(created.id);
    for (const extra of ids.slice(1)) await f.links.link(f.ctx, id, extra);
    await setOwner(f.dataSource, id, null);
    return { id, counterpartyIds: ids };
};
const list = (filter?: object): ReturnType<PartnerUnmanagedWorklistService['list']> =>
    unmanaged.list(f.ctx, { filter } as Parameters<PartnerUnmanagedWorklistService['list']>[1]);
const names = async (filter?: object): Promise<string[]> =>
    (await list(filter)).items.map(i => i.name).sort();

describe('partners without a manager: group column and filter', () => {
    it('shows the direct group names of the open counterparties, distinct and bounded', async () => {
        await partnerWith('Mixed', ['leaf', 'leaf', 'sibling', null, 'unknown-code']);
        const [item] = (await list()).items;
        expect([...(item?.groupNames ?? [])].sort()).toEqual([
            'Retail',
            'Wholesale east',
            'unknown-code',
        ]);
        const many = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'];
        await partnerWith('Many', many);
        const found = (await list()).items.find(i => i.name === 'Many');
        expect(found?.groupNames).toHaveLength(5);
        await partnerWith('Ungrouped', [null]);
        expect((await list()).items.find(i => i.name === 'Ungrouped')?.groupNames).toEqual([]);
    });

    it('a group matches its whole subtree, a sibling group does not', async () => {
        await partnerWith('In subgroup', ['leaf']);
        await partnerWith('In group', ['top']);
        await partnerWith('Elsewhere', ['sibling']);
        await partnerWith('No group', [null]);
        expect(await names(inGroup('top'))).toEqual(['In group', 'In subgroup']);
        expect(await names(inGroup('leaf'))).toEqual(['In subgroup']);
        expect(await names(inGroup('sibling'))).toEqual(['Elsewhere']);
        expect(await names(notInGroup('sibling'))).toEqual(['In group', 'In subgroup', 'No group']);
        expect((await list(inGroup('top'))).totalItems).toBe(2);
    });

    it('a partner with a counterparty in the group and one outside is found once and kept by inGroup', async () => {
        await partnerWith('Both', ['leaf', 'sibling']);
        expect(await names(inGroup('top'))).toEqual(['Both']);
        expect(await names(inGroup('top', 'leaf'))).toEqual(['Both']);
        expect(await names(notInGroup('top'))).toEqual([]);
    });

    it('treats hostile group input as data', async () => {
        await partnerWith('Plain', ['leaf']);
        expect(await names(inGroup("x'); DROP TABLE partner; --"))).toEqual([]);
        expect(await names(inGroup("' OR '1'='1"))).toEqual([]);
        expect((await list()).totalItems).toBe(1);
    });

    it('never matches or names a group of a counterparty the caller cannot see', async () => {
        const mixed = await partnerWith('Mixed', ['sibling', 'leaf']);
        f.state.scope = { kind: 'manager', administratorId: 1 };
        f.state.hiddenCounterparties = [mixed.counterpartyIds[1] as number];
        expect(await names(inGroup('top'))).toEqual([]);
        expect(await names(inGroup('sibling'))).toEqual(['Mixed']);
        expect((await list()).items[0]?.groupNames).toEqual(['Retail']);
    });
});

describe('partners without a manager: ERP managers', () => {
    const mirror = (counterpartyId: number, managerId: string | null, managerIds: string[]) =>
        f.dataSource.query(
            `INSERT INTO counterparty_erp ("erpId", "managerId", "managerIds")
             SELECT "erpId", $2, $3 FROM counterparty WHERE id = $1`,
            [counterpartyId, managerId, JSON.stringify(managerIds)],
        );

    it('names the owner and team ids by administrator, then ERP user, then the stored id', async () => {
        await f.dataSource.query(
            `INSERT INTO administrator (id, "firstName", "lastName") VALUES (5, 'Ann', 'Example'), (6, 'Gone', 'Admin');
             UPDATE administrator SET "deletedAt" = now() WHERE id = 6;
             INSERT INTO erp_user ("erpId", "fullName", "administratorId") VALUES
               ('u-1', 'Ann ERP name', '5'), ('u-2', 'Bob Erp', NULL), ('u-4', 'Dan Erp', '6')`,
        );
        const p = await partnerWith('Team', ['top', 'leaf']);
        await mirror(p.counterpartyIds[0] as number, 'u-1', ['u-1', 'u-2']);
        await mirror(p.counterpartyIds[1] as number, null, ['u-2', 'u-3', 'u-4', '']);
        await f.dataSource.query(`UPDATE counterparty SET "managerErpId" = 'u-2' WHERE id = $1`, [
            p.counterpartyIds[1],
        ]);
        const [item] = (await list()).items;
        expect([...(item?.erpManagers ?? [])].sort()).toEqual([
            'Ann Example',
            'Bob Erp',
            'Dan Erp',
            'u-3',
        ]);
    });

    it('is empty when the ERP names nobody, and bounded to 10', async () => {
        await partnerWith('Nobody', ['top']);
        expect((await list()).items[0]?.erpManagers).toEqual([]);
        const p = await partnerWith('Crowd', ['top']);
        const ids = Array.from({ length: 14 }, (_, i) => `m${String(i).padStart(2, '0')}`);
        await mirror(p.counterpartyIds[0] as number, null, ids);
        const crowd = (await list()).items.find(i => i.name === 'Crowd');
        expect(crowd?.erpManagers).toEqual(ids.slice(0, 10));
    });

    it('lists only the managers of counterparties the caller sees', async () => {
        const p = await partnerWith('Split', ['top', 'leaf']);
        await mirror(p.counterpartyIds[0] as number, null, ['visible-user']);
        await mirror(p.counterpartyIds[1] as number, null, ['secret-user']);
        f.state.scope = { kind: 'manager', administratorId: 1 };
        f.state.hiddenCounterparties = [p.counterpartyIds[1] as number];
        expect((await list()).items[0]?.erpManagers).toEqual(['visible-user']);
    });
});

describe('portal users without a partner: group column and filter', () => {
    const login = (counterpartyId: number, email: string): Promise<unknown> =>
        f.dataSource.query(
            `INSERT INTO customer ("emailAddress", "customFieldsCounterpartyid", "customFieldsPortalrole")
             VALUES ($1, $2, 'buyer')`,
            [email, String(counterpartyId)],
        );
    const emails = async (filter?: object): Promise<string[]> =>
        (await portalUsers.list(f.ctx, { filter } as Parameters<typeof portalUsers.list>[1])).items
            .map(i => i.emailAddress)
            .sort();

    it('shows the direct group and filters by the subtree of a group', async () => {
        await login(await grouped('Sub org', 'leaf'), 'sub@example.test');
        await login(await grouped('Retail org', 'sibling'), 'retail@example.test');
        await login(await grouped('Loose org', null), 'loose@example.test');
        const rows = (await portalUsers.list(f.ctx, {})).items;
        expect(rows.find(r => r.emailAddress === 'sub@example.test')?.groupName).toBe(
            'Wholesale east',
        );
        expect(rows.find(r => r.emailAddress === 'loose@example.test')?.groupName).toBe('');
        expect(await emails({ shortName: { inGroup: ['top'] } })).toEqual(['sub@example.test']);
        expect(await emails({ shortName: { notInGroup: ['sibling'] } })).toEqual([
            'loose@example.test',
            'sub@example.test',
        ]);
        expect(await emails({ shortName: { inGroup: ["x'; --"] } })).toEqual([]);
    });

    it('does not reach a hidden counterparty through its group', async () => {
        const hidden = await grouped('Hidden org', 'leaf');
        await login(hidden, 'hidden@example.test');
        f.state.hiddenCounterparties = [hidden];
        expect(await emails({ shortName: { inGroup: ['top'] } })).toEqual([]);
    });
});

describe('site defects: group column and filter', () => {
    const siteNames = async (filter?: object): Promise<string[]> =>
        (
            await f.siteRead.defects(f.ctx, { filter } as Parameters<typeof f.siteRead.defects>[1])
        ).items
            .map(i => i.name)
            .sort();

    it('shows the owner group and filters by the subtree of a group', async () => {
        await f.site(await grouped('Sub owner', 'leaf'), { name: 'S1', address: '' });
        await f.site(await grouped('Retail owner', 'sibling'), { name: 'S2', address: '' });
        const loose = await f.site(await grouped('Loose owner', null), { name: 'S3', address: '' });
        const all = (await f.siteRead.defects(f.ctx, {})).items;
        expect(all.find(i => i.name === 'S1')?.groupName).toBe('Wholesale east');
        expect(all.find(i => i.siteId === loose.id)?.groupName).toBe('');
        expect(await siteNames({ counterpartyName: { inGroup: ['top'] } })).toEqual(['S1']);
        expect(await siteNames({ counterpartyName: { notInGroup: ['sibling'] } })).toEqual([
            'S1',
            'S3',
        ]);
        expect(await siteNames({ counterpartyName: { inGroup: ["x'); --"] } })).toEqual([]);
    });

    it('does not reach a site of a hidden counterparty through its group', async () => {
        const owner = await grouped('Hidden owner', 'leaf');
        await f.site(owner, { name: 'H1', address: '' });
        f.state.hiddenCounterparties = [owner];
        expect(await siteNames({ counterpartyName: { inGroup: ['top'] } })).toEqual([]);
    });
});
