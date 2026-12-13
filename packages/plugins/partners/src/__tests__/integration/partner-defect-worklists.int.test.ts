import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { isUnmanaged, lacksCurrentPartner } from '../../partner-defect-rules';
import { PartnerPortalUsersWorklistService } from '../../partner-portal-users-worklist.service';
import { PartnerUnmanagedWorklistService } from '../../partner-unmanaged-worklist.service';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: both worklists are SQL twins of the predicates in partner-defect-rules.ts.
let f: PartnerFixture;
let unmanaged: PartnerUnmanagedWorklistService;
let portalUsers: PartnerPortalUsersWorklistService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_defect_worklists');
    await f.dataSource.query(
        `CREATE TABLE "customer" ("id" serial PRIMARY KEY, "createdAt" timestamp NOT NULL DEFAULT now(),
         "deletedAt" timestamp, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '',
         "emailAddress" varchar NOT NULL, "customFieldsCounterpartyid" varchar, "customFieldsPortalrole" varchar);
         CREATE TABLE "erp_user" ("erpId" varchar, "fullName" varchar, "administratorId" varchar)`,
    );
    unmanaged = new PartnerUnmanagedWorklistService(f.connection, f.scopes, f.counterpartyService);
    portalUsers = new PartnerPortalUsersWorklistService(f.counterpartyService);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "customer" RESTART IDENTITY');
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (
    name: string,
    over: { owner?: string | null; status?: string; extra?: number[] } = {},
): Promise<{ id: number; counterpartyId: number }> => {
    const own = await f.counterparty(`${name} own`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name,
        responsibleAdministratorId: '1',
    });
    const id = Number(created.id);
    for (const extra of over.extra ?? []) await f.links.link(f.ctx, id, extra);
    await setOwner(f.dataSource, id, over.owner === undefined ? null : over.owner);
    await f.dataSource.query(`UPDATE partner SET "status" = $2 WHERE id = $1`, [
        id,
        over.status ?? 'active',
    ]);
    return { id, counterpartyId: own };
};
const names = async (
    args: { filter?: object; take?: number; skip?: number } = {},
): Promise<string[]> =>
    (await unmanaged.list(f.ctx, args as Parameters<typeof unmanaged.list>[1])).items.map(
        i => i.name,
    );

describe('partners without a manager', () => {
    it('lists exactly what the predicate accepts, retired and inactive ones never', async () => {
        const rows = [
            { name: 'A null', owner: null },
            { name: 'B blank', owner: '  ' },
            { name: 'C owned', owner: '7' },
            { name: 'D inactive', owner: null, status: 'inactive' },
        ];
        const made = new Map<string, { status: string; owner: string | null }>();
        for (const r of rows) {
            await partnerOf(r.name, { owner: r.owner, status: r.status });
            made.set(r.name, { status: r.status ?? 'active', owner: r.owner });
        }
        const retired = await partnerOf('E retired', { owner: null });
        const survivor = await partnerOf('F survivor', { owner: '7' });
        await f.dataSource.query(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            retired.id,
            survivor.id,
        ]);
        made.set('E retired', { status: 'active', owner: null });
        made.set('F survivor', { status: 'active', owner: '7' });
        const expected = [...made]
            .filter(([name, v]) =>
                isUnmanaged({
                    status: v.status,
                    retiredIntoPartnerId: name === 'E retired' ? survivor.id : null,
                    responsibleAdministratorId: v.owner,
                }),
            )
            .map(([name]) => name)
            .sort();
        expect((await names()).sort()).toEqual(expected);
        expect(expected).toEqual(['A null', 'B blank']);
    });

    it('counts the open counterparties and pages with a cap of 50', async () => {
        const extra = await f.counterparty('Extra');
        await partnerOf('Counted', { extra: [extra] });
        const [item] = (await unmanaged.list(f.ctx, {})).items;
        expect(item).toMatchObject({ name: 'Counted', counterpartyCount: 2 });
        for (let i = 0; i < 54; i++) await partnerOf(`Bulk ${String(i).padStart(2, '0')}`);
        const first = await unmanaged.list(f.ctx, { take: 500 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBe(55);
        const rest = await unmanaged.list(f.ctx, { take: 50, skip: 50 });
        expect(rest.items).toHaveLength(5);
        expect((await unmanaged.list(f.ctx, { take: 0 })).items).toEqual([]);
    });

    it('filters by name and treats hostile text as data', async () => {
        await partnerOf("O'Brien; DROP TABLE partner; --");
        await partnerOf('Other');
        const hit = await names({
            filter: { name: { contains: "O'Brien; DROP TABLE partner; --" } },
        });
        expect(hit).toEqual(["O'Brien; DROP TABLE partner; --"]);
        expect(await names({ filter: { name: { contains: "x' OR '1'='1" } } })).toEqual([]);
        expect((await unmanaged.list(f.ctx, {})).totalItems).toBe(2);
    });

    describe('a limited scope', () => {
        it('sees an unmanaged partner through a counterparty it sees, and nothing else', async () => {
            const inScope = await partnerOf('In scope');
            const outside = await partnerOf('Outside');
            f.state.scope = { kind: 'manager', administratorId: 1 };
            f.state.hiddenCounterparties = [outside.counterpartyId];
            expect(await names()).toEqual(['In scope']);
            expect(inScope.id).toBeGreaterThan(0);
        });

        it('counts only the counterparties it sees, and a partner with only hidden ones vanishes', async () => {
            const hidden = await f.counterparty('Hidden member');
            const mixed = await partnerOf('Mixed', { extra: [hidden] });
            f.state.scope = { kind: 'manager', administratorId: 1 };
            f.state.hiddenCounterparties = [hidden];
            const [item] = (await unmanaged.list(f.ctx, {})).items;
            expect(item).toMatchObject({ name: 'Mixed', counterpartyCount: 1 });
            f.state.hiddenCounterparties = [hidden, mixed.counterpartyId];
            expect(await names()).toEqual([]);
        });

        it('ignores a closed link and a filter on a hidden counterparty never matches', async () => {
            const hidden = await f.counterparty('Secret Org');
            const closed = await partnerOf('Closed link');
            await f.dataSource.query(
                `UPDATE partner_counterparty SET "validTo" = CURRENT_DATE WHERE "partnerId" = $1`,
                [closed.id],
            );
            await partnerOf('Visible', { extra: [hidden] });
            f.state.scope = { kind: 'manager', administratorId: 1 };
            expect(await names()).toEqual(['Visible']);
            f.state.hiddenCounterparties = [hidden];
            expect(await names({ filter: { counterpartyName: { contains: 'Secret' } } })).toEqual(
                [],
            );
        });

        it('a caller without an administrator sees nothing', async () => {
            await partnerOf('Any');
            f.state.scope = { kind: 'manager' };
            expect(await names()).toEqual([]);
        });
    });
});

const login = (counterpartyId: number, email: string, deleted = false): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO customer ("firstName", "lastName", "emailAddress", "customFieldsCounterpartyid",
         "customFieldsPortalrole", "deletedAt") VALUES ('First', 'Last', $1, $2, 'buyer', $3)`,
        [email, String(counterpartyId), deleted ? new Date() : null],
    );
const emails = async (
    args: { filter?: object; take?: number; skip?: number } = {},
): Promise<string[]> =>
    (await portalUsers.list(f.ctx, args as Parameters<typeof portalUsers.list>[1])).items.map(
        i => i.emailAddress,
    );

describe('portal users without a partner', () => {
    it('lists active logins of counterparties with no current partner, matching the predicate', async () => {
        const linked = await partnerOf('Linked');
        const bare = await f.counterparty('Bare');
        const closed = await f.counterparty('Closed');
        const retiredMember = await f.counterparty('Retired member');
        const survivor = await partnerOf('Survivor');
        const dead = await partnerOf('Dead', { extra: [retiredMember] });
        await f.dataSource.query(`UPDATE partner SET "retiredIntoPartnerId" = $2 WHERE id = $1`, [
            dead.id,
            survivor.id,
        ]);
        await f.links.link(f.ctx, survivor.id, closed);
        await f.dataSource.query(
            `UPDATE partner_counterparty SET "validTo" = CURRENT_DATE WHERE "counterpartyId" = $1`,
            [closed],
        );
        await login(linked.counterpartyId, 'linked@example.test');
        await login(bare, 'bare@example.test');
        await login(bare, 'bare-off@example.test', true);
        await login(closed, 'closed@example.test');
        await login(dead.counterpartyId, 'retired-own@example.test');
        await login(retiredMember, 'retired-member@example.test');
        const expected = new Map<string, boolean>([
            [
                'linked@example.test',
                lacksCurrentPartner([{ validTo: null, partnerRetired: false }]),
            ],
            ['bare@example.test', lacksCurrentPartner([])],
            [
                'closed@example.test',
                lacksCurrentPartner([{ validTo: '2026-01-01', partnerRetired: false }]),
            ],
            [
                'retired-own@example.test',
                lacksCurrentPartner([{ validTo: null, partnerRetired: true }]),
            ],
            [
                'retired-member@example.test',
                lacksCurrentPartner([{ validTo: null, partnerRetired: true }]),
            ],
        ]);
        const want = [...expected].filter(([, lacks]) => lacks).map(([email]) => email);
        expect((await emails()).sort()).toEqual(want.sort());
        expect(want).not.toContain('linked@example.test');
    });

    it('shows the counterparty, never lists a hidden one and pages with a cap of 50', async () => {
        const seen = await f.counterparty('Seen org');
        const hidden = await f.counterparty('Hidden org');
        await login(seen, 'seen@example.test');
        await login(hidden, 'hidden@example.test');
        f.state.hiddenCounterparties = [hidden];
        const result = await portalUsers.list(f.ctx, {});
        expect(result.totalItems).toBe(1);
        expect(result.items[0]).toMatchObject({
            emailAddress: 'seen@example.test',
            counterpartyId: seen,
            counterpartyName: 'Seen org',
            portalRole: 'buyer',
        });
        f.state.hiddenCounterparties = [];
        await f.dataSource.query(
            `INSERT INTO customer ("firstName", "lastName", "emailAddress", "customFieldsCounterpartyid", "customFieldsPortalrole")
             SELECT 'First', 'Last', 'bulk' || lpad(g::text, 2, '0') || '@example.test', $1, 'buyer'
             FROM generate_series(0, 53) g`,
            [String(seen)],
        );
        const first = await portalUsers.list(f.ctx, { take: 500 });
        expect(first.items).toHaveLength(50);
        expect(first.totalItems).toBe(56);
        expect((await portalUsers.list(f.ctx, { take: 50, skip: 50 })).items).toHaveLength(6);
        expect((await portalUsers.list(f.ctx, { take: 0 })).items).toEqual([]);
    });

    it('takes the counterparty filter and treats hostile text as data', async () => {
        const a = await f.counterparty("O'Brien; DROP TABLE counterparty; --");
        const b = await f.counterparty('Plain');
        await login(a, 'a@example.test');
        await login(b, 'b@example.test');
        expect(
            await emails({
                filter: { shortName: { contains: "O'Brien; DROP TABLE counterparty; --" } },
            }),
        ).toEqual(['a@example.test']);
        expect(await emails({ filter: { shortName: { contains: "x' OR '1'='1" } } })).toEqual([]);
        expect((await portalUsers.list(f.ctx, {})).totalItems).toBe(2);
    });
});
