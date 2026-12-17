import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { DEPARTMENTS, counterpartyErpId } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const LIST = `query($f: PartnerFilterParameter, $s: PartnerSortParameter) { partners(options: { take: 50, filter: $f, sort: $s }) { items { id creditUsedMinor turnover12mMinor territories { id name } } } }`;
const ROLES = `query($id: ID!) { administrator(id: $id) { user { roles { id } } } }`;
const SET_ROLES = `mutation($i: UpdateAdministratorInput!) { updateAdministrator(input: $i) { id } }`;
const FIGURES = ['ReadPartners', 'ReadCounterpartyCredit', 'ReadTerritories'];

interface Item {
    id: string;
    creditUsedMinor: number | null;
    turnover12mMinor: number | null;
    territories: { id: string; name: string }[];
}

// a-free (branch A, no manager) is seen by head-a; b-team is not. Their ledger rows belong to this spec.
const VISIBLE = { used: 700, turnover: 1000 };
const HIDDEN = { used: 200, turnover: 50 };

describe('partner list figures', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-figures-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    const original = new Map<string, string[]>();
    let root: string;
    let director: string;
    let partnerId: string;
    let territoryId: string;
    let channelName: string;
    let wideHead: string;

    const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function role(permissions: string[], scopes: object, label: string): Promise<string> {
        const code = `probe-partner-figures-${label}-${suffix}`;
        const made = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(made.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify(scopes) },
        );
        return made.createRole.id;
    }

    async function actor(label: string, roleId: string): Promise<string> {
        const email = `partner-figures-${label}-${suffix}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Figures',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [roleId],
                },
            },
        );
        created.admins.push(made.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    async function onDb(run: (db: Client) => Promise<void>): Promise<void> {
        const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await db.connect();
        try {
            await run(db);
        } finally {
            await db.end();
        }
    }

    const erpIds = [counterpartyErpId('a-free'), counterpartyErpId('b-team')];

    beforeAll(async () => {
        root = await staffToken('superadmin');
        director = await staffToken('director');
        await freeFromSeedPartner(director, ['a-free', 'b-team']);
        const made = await call<{ createPartner: { id: string } }>(
            `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`,
            {
                i: {
                    counterpartyId: seed().counterparties['a-free'],
                    name: `Figures access ${suffix}`,
                    responsibleAdministratorId: seed().admins['manager-b'],
                },
            },
        );
        partnerId = made.createPartner.id;
        await call(
            `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`,
            { p: partnerId, c: seed().counterparties['b-team'] },
        );
        channelName = `probe figures channel ${suffix}`;
        const channel = await call<{ createSalesChannel: { id: string } }>(
            `mutation($n: String!) { createSalesChannel(name: $n) { id } }`,
            { n: channelName },
        );
        const territory = await call<{ createTerritory: { id: string } }>(
            `mutation($i: CreateTerritoryInput!) { createTerritory(input: $i) { id } }`,
            {
                i: {
                    name: `probe figures ${suffix}`,
                    departmentErpId: DEPARTMENTS.root,
                    channelId: channel.createSalesChannel.id,
                    assigneeAdministratorId: seed().admins['manager-a'],
                },
            },
        );
        territoryId = territory.createTerritory.id;
        await call(
            `mutation($t: ID!, $p: [ID!]!) { addTerritoryPartners(territoryId: $t, partnerIds: $p) { id } }`,
            { t: territoryId, p: [partnerId] },
        );
        await onDb(async db => {
            const [{ code }] = (
                await db.query(
                    `SELECT "defaultCurrencyCode" AS code FROM channel WHERE code = '__default_channel__'`,
                )
            ).rows;
            const rows: [string, number, number][] = [
                [erpIds[0], VISIBLE.used, VISIBLE.turnover],
                [erpIds[1], HIDDEN.used, HIDDEN.turnover],
            ];
            for (const [erp, used, turnover] of rows) {
                await db.query(
                    `INSERT INTO settlement_balance ("balanceKey", "organizationErpId", "counterpartyErpId", "contractErpId", "counterpartyId", currency, "openingBalance", "closingBalance", "sourceVersion")
                     SELECT $1::text, 'probe-org', $2::text, 'probe-contract', c.id::text, $3::text, 0, $4::bigint, '1' FROM counterparty c WHERE c."erpId" = $2::text`,
                    [`probe-figures-${suffix}-${erp}`, erp, code, used],
                );
                await db.query(
                    `INSERT INTO settlement_turnover_daily ("counterpartyErpId", day, currency, "turnoverMinor", "saleDocuments") VALUES ($1, CURRENT_DATE - 3, $2, $3, 1)`,
                    [erp, code, turnover],
                );
            }
        });
        wideHead = await role(FIGURES, { partner: 'all', territory: 'all' }, 'wide');
        const headId = seed().admins['head-a'];
        const current = await admin<{ administrator: { user: { roles: { id: string }[] } } }>(
            root,
            ROLES,
            { id: headId },
        );
        const ids = current.data!.administrator.user.roles.map(r => r.id);
        original.set(headId, ids);
        await call(SET_ROLES, { i: { id: headId, roleIds: [...ids, wideHead] } });
    });

    afterAll(async () => {
        for (const [id, roleIds] of original) await admin(root, SET_ROLES, { i: { id, roleIds } });
        await onDb(async db => {
            await db.query(`DELETE FROM settlement_balance WHERE "balanceKey" LIKE $1`, [
                `probe-figures-${suffix}-%`,
            ]);
            await db.query(
                `DELETE FROM settlement_turnover_daily WHERE "counterpartyErpId" = ANY($1)`,
                [erpIds],
            );
            await db.query(`DELETE FROM partner_territory_member WHERE "territoryId" = $1`, [
                territoryId,
            ]);
            await db.query(`DELETE FROM territory_assignee WHERE "territoryId" = $1`, [
                territoryId,
            ]);
            await db.query(`DELETE FROM territory WHERE id = $1`, [territoryId]);
            await db.query(`DELETE FROM sales_channel WHERE name = $1`, [channelName]);
        });
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
        if (partnerId) await restoreToSeedPartner(director, [partnerId]);
    });

    const mine = async (token: string, f?: object, s?: object): Promise<Item | undefined> => {
        const result = await admin<{ partners: { items: Item[] } }>(token, LIST, { f, s });
        expect(result.errors).toEqual([]);
        return result.data!.partners.items.find(i => i.id === partnerId);
    };

    it('shows the sum over every counterparty to the whole-company caller', async () => {
        const item = await mine(director);
        expect(item).toMatchObject({
            creditUsedMinor: VISIBLE.used + HIDDEN.used,
            turnover12mMinor: VISIBLE.turnover + HIDDEN.turnover,
            territories: [{ id: territoryId }],
        });
    });

    it('sums only the counterparties the caller sees; a hidden one changes neither value nor order', async () => {
        const token = await staffToken('head-a');
        const item = await mine(token);
        expect(item).toMatchObject({
            creditUsedMinor: VISIBLE.used,
            turnover12mMinor: VISIBLE.turnover,
        });
        expect(await mine(token, { creditUsedMinor: { eq: VISIBLE.used } })).toBeDefined();
        expect(
            await mine(token, { creditUsedMinor: { eq: VISIBLE.used + HIDDEN.used } }),
        ).toBeUndefined();
        expect(await mine(token, { turnover12mMinor: { eq: VISIBLE.turnover } })).toBeDefined();
        const sorted = await admin<{ partners: { items: Item[] } }>(token, LIST, {
            s: { creditUsedMinor: 'DESC' },
        });
        expect(sorted.errors).toEqual([]);
    });

    it('withholds figures and territories without the rights', async () => {
        const noCredit = await actor(
            'no-credit',
            await role(
                ['ReadPartners', 'ReadTerritories'],
                { partner: 'all', counterparty: 'all', territory: 'all' },
                'nc',
            ),
        );
        expect(await mine(noCredit)).toMatchObject({
            creditUsedMinor: null,
            turnover12mMinor: null,
            territories: [{ id: territoryId }],
        });
        const noTerritory = await actor(
            'no-territory',
            await role(
                ['ReadPartners', 'ReadCounterpartyCredit'],
                { partner: 'all', counterparty: 'all' },
                'nt',
            ),
        );
        expect(await mine(noTerritory)).toMatchObject({
            creditUsedMinor: VISIBLE.used + HIDDEN.used,
            territories: [],
        });
    });

    it('refuses filter and sort by a figure without the right, also inside _and/_or', async () => {
        const token = await actor(
            'denied',
            await role(['ReadPartners'], { partner: 'all', counterparty: 'all' }, 'denied'),
        );
        const attempts: [object?, object?][] = [
            [{ creditUsedMinor: { gt: 0 } }],
            [{ _and: [{ _or: [{ turnover12mMinor: { gt: 0 } }] }] }],
            [{ creditLimitAmount: { gt: 0 } }],
            [{ territoryId: { in: [territoryId] } }],
            [undefined, { creditUsedMinor: 'ASC' }],
            [undefined, { turnover12mMinor: 'DESC' }],
        ];
        for (const [f, s] of attempts) {
            const result = await admin(token, LIST, { f, s });
            expect(result.errors.join()).toMatch(DENIED);
        }
    });
});
