import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerPortalUsersService } from '../../partner-portal-users.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the login link lives in a custom-field column of the customer table (a minimal copy here).
let f: PartnerFixture;
let service: PartnerPortalUsersService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_portal_users');
    await f.dataSource.query(
        `CREATE TABLE "customer" ("id" serial PRIMARY KEY, "createdAt" timestamp NOT NULL DEFAULT now(),
         "deletedAt" timestamp, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '',
         "emailAddress" varchar NOT NULL, "phoneNumber" varchar, "userId" integer, "customFieldsCounterpartyid" varchar, "customFieldsPortalrole" varchar)`,
    );
    await f.dataSource.query(
        `CREATE TABLE "user" ("id" serial PRIMARY KEY, "deletedAt" timestamp, "lastLogin" timestamp)`,
    );
    service = new PartnerPortalUsersService(f.connection, f.read);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "customer", "user" RESTART IDENTITY');
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (name: string, extra: number[] = []): Promise<number> => {
    const own = await f.counterparty(`${name} own`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name,
        responsibleAdministratorId: '1',
    });
    for (const id of extra) await f.links.link(f.ctx, Number(created.id), id);
    return Number(created.id);
};
const login = (
    counterpartyId: number,
    email: string,
    over: { role?: string | null; deleted?: boolean } = {},
): Promise<unknown> =>
    f.dataSource.query(
        `INSERT INTO customer ("firstName", "lastName", "emailAddress", "customFieldsCounterpartyid",
         "customFieldsPortalrole", "deletedAt") VALUES ('First', 'Last', $1, $2, $3, $4)`,
        [email, String(counterpartyId), over.role ?? 'buyer', over.deleted ? new Date() : null],
    );

describe('partner portal users', () => {
    it('returns phone and last login batched across counterparties, null for a user who never logged in', async () => {
        const a = await f.counterparty('A');
        const b = await f.counterparty('B');
        const hidden = await f.counterparty('Hidden');
        const partner = await partnerOf('P', [a, b, hidden]);
        const at = new Date('2026-12-01T10:00:00Z');
        await f.dataSource.query(`INSERT INTO "user" ("lastLogin") VALUES ($1), (NULL), ($1)`, [
            at,
        ]);
        await login(a, 'a@example.test');
        await login(b, 'b@example.test');
        await login(hidden, 'h@example.test');
        await f.dataSource.query(`UPDATE customer SET "userId" = id, "phoneNumber" = '+100' || id`);
        f.state.hiddenCounterparties = [hidden];
        const users = (await service.list(f.ctx, partner, {})).items.flatMap(i => i.users);
        expect(users.map(u => [u.emailAddress, u.phoneNumber, u.lastLoginAt])).toEqual([
            ['a@example.test', '+1001', at],
            ['b@example.test', '+1002', null],
        ]);
    });

    it('lists the logins of every counterparty, deactivated ones as inactive, and counts none for a bare one', async () => {
        const second = await f.counterparty('Second');
        const bare = await f.counterparty('Bare');
        const partner = await partnerOf('P', [second, bare]);
        await login(second, 'a@example.test', { role: 'client_admin' });
        await login(second, 'b@example.test', { deleted: true });
        const result = await service.list(f.ctx, partner, {});
        expect(result.totalItems).toBe(3);
        const bySecond = result.items.find(i => i.counterpartyId === second);
        expect(bySecond?.userCount).toBe(2);
        expect(bySecond?.users.map(u => [u.emailAddress, u.portalRole, u.active])).toEqual([
            ['a@example.test', 'client_admin', true],
            ['b@example.test', 'buyer', false],
        ]);
        const bareItem = result.items.find(i => i.counterpartyId === bare);
        expect(bareItem).toMatchObject({ userCount: 0, users: [] });
    });

    it('neither lists nor counts a counterparty the caller cannot see, and ignores other partners', async () => {
        const hidden = await f.counterparty('Hidden');
        const shown = await f.counterparty('Shown');
        const partner = await partnerOf('P', [hidden, shown]);
        const foreign = await f.counterparty('Foreign');
        await partnerOf('Other', [foreign]);
        await login(hidden, 'hidden@example.test');
        await login(shown, 'shown@example.test');
        await login(foreign, 'other@example.test');
        f.state.hiddenCounterparties = [hidden];
        const result = await service.list(f.ctx, partner, {});
        expect(result.totalItems).toBe(2);
        const emails = result.items.flatMap(i => i.users.map(u => u.emailAddress));
        expect(emails).toEqual(['shown@example.test']);
        expect(result.items.map(i => i.counterpartyId)).not.toContain(hidden);
    });

    it('answers empty for a partner outside the caller scope', async () => {
        const partner = await partnerOf('P');
        await login(
            (await f.read.counterparties(f.ctx, partner, {})).items[0].counterpartyId,
            'x@example.test',
        );
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect(await service.list(f.ctx, partner, {})).toEqual({ items: [], totalItems: 0 });
    });

    it('bounds the logins per counterparty and the counterparties per page', async () => {
        const heavy = await f.counterparty('Heavy');
        const many = await f.bulkCounterparties(54, null);
        const partner = await partnerOf('P', [heavy]);
        await f.dataSource.getRepository(PartnerCounterparty).save(
            many.map(id => ({
                partnerId: partner,
                counterpartyId: id,
                validFrom: '2020-01-01',
                validTo: null,
            })),
        );
        for (let i = 0; i < 25; i++) await login(heavy, `u${i}@example.test`);
        const first = await service.list(f.ctx, partner, { take: 500 });
        expect(first.totalItems).toBe(56);
        expect(first.items).toHaveLength(50);
        const heavyItem = first.items.find(i => i.counterpartyId === heavy);
        expect(heavyItem?.userCount).toBe(25);
        expect(heavyItem?.users).toHaveLength(20);
        expect((await service.list(f.ctx, partner, { take: 50, skip: 50 })).items).toHaveLength(6);
    });
});
