import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DocumentScopePort } from '@mivend/plugin-price-entry';

import { DocumentScopeAdapter } from '../../document-scope.adapter';
import type { SaveScopeInput } from '../../scope-save.service';
import { crit, ctxWith, openScopeDb, seedBase, tree, type ScopeDb } from './scope-fixture';

// Real Postgres: who the scope of a commercial document takes, and when that scope may change.
let scopes: ScopeDb;
let adapter: DocumentScopeAdapter;
const ctx = ctxWith([
    'ReadCounterpartyCredit',
    'ReadCounterparty',
    'ReadPartners',
    'ManageCommercialScope',
]);
let request: string;

const input = (criteria = [crit('counterparty.partner', 'in', ['1'])]): SaveScopeInput => ({
    ownerType: 'special-terms',
    ownerUuid: request,
    subjectType: 'counterparty',
    tree: tree(criteria),
});
const locked = { code: 'SCOPE_OWNER_LOCKED' };
const outside = async (counterparty: string | null): Promise<boolean> =>
    (await adapter.outside(ctx, [request], counterparty)).has(request);
const file = async (status: string, initiator = '1'): Promise<{ id: number; uuid: string }> => {
    const [row] = await scopes.db.query(
        `INSERT INTO discount_grant_request (uuid, status, "initiatorAdministratorId")
         VALUES ($1, $2, $3) RETURNING id, uuid::text AS uuid`,
        [randomUUID(), status, initiator],
    );
    return row;
};

beforeAll(async () => {
    scopes = await openScopeDb('scope_document');
    await scopes.db.query(`
        CREATE TABLE discount_grant_request (id serial primary key, uuid uuid, status varchar, "initiatorAdministratorId" varchar, "ruleErpId" varchar);
        CREATE TABLE marketing_activity (id serial primary key, uuid uuid);
        CREATE TABLE discount_registry_entry (id serial primary key, "grantRequestId" varchar);
        CREATE TABLE marketing_activity_mechanic (id serial primary key, "activityId" int, "registryEntryId" int);`);
    adapter = new DocumentScopeAdapter(
        scopes.saved,
        scopes.saver,
        new DocumentScopePort(),
        scopes.connection,
    );
});
afterAll(async () => scopes.close());
beforeEach(async () => {
    await seedBase(scopes.db);
    await scopes.db.query(
        `TRUNCATE discount_grant_request, marketing_activity, discount_registry_entry, marketing_activity_mechanic, applicability_scope, scope_group, scope_criterion, scope_frozen_member, scope_history RESTART IDENTITY`,
    );
    request = (await file('draft')).uuid;
});

describe('scope of special terms', () => {
    it('keeps in the counterparties of the chosen partner and leaves out the rest', async () => {
        const document = { ownerType: 'special-terms', ownerUuid: request } as const;
        expect(await adapter.exists(ctx, document)).toBe(false);
        expect(await outside('1')).toBe(false);
        await scopes.saver.save(ctx, input());
        expect(await adapter.exists(ctx, document)).toBe(true);
        expect(await adapter.exists(ctx, { ...document, ownerType: 'marketing-activity' })).toBe(
            false,
        );
        expect(await outside('1')).toBe(false);
        expect(await outside('3')).toBe(true);
        expect(await outside(null)).toBe(true);
    });

    it('lets an exclusion win over the inclusion', async () => {
        await scopes.saver.save(
            ctx,
            input([
                crit('counterparty.partner', 'in', ['1']),
                crit('counterparty.member', 'in', ['2'], true),
            ]),
        );
        expect(await outside('1')).toBe(false);
        expect(await outside('2')).toBe(true);
    });

    it('takes territories and channels of the partner', async () => {
        await scopes.saver.save(ctx, input([crit('counterparty.territory', 'in', ['11'])]));
        expect(await outside('1')).toBe(false);
        expect(await outside('3')).toBe(true);
    });

    it.each(['submitted', 'approved', 'returned', 'rejected'])(
        'cannot be changed once the request is %s',
        async status => {
            const saved = await scopes.saver.save(ctx, input());
            await scopes.db.query(`UPDATE discount_grant_request SET status = $1`, [status]);
            const changed = input([crit('counterparty.partner', 'in', ['2'])]);
            await expect(
                scopes.saver.save(ctx, { ...changed, expectedVersion: 1 }),
            ).rejects.toMatchObject(locked);
            await expect(scopes.freezer.freeze(ctx, saved.uuid)).rejects.toMatchObject(locked);
            expect(await outside('1')).toBe(false);
        },
    );

    it("refuses another manager's draft, a missing document and a second purpose", async () => {
        const changed = input();
        await expect(
            scopes.saver.save(ctx, { ...changed, ownerUuid: (await file('draft', '2')).uuid }),
        ).rejects.toMatchObject(locked);
        await expect(
            scopes.saver.save(ctx, { ...changed, ownerUuid: randomUUID() }),
        ).rejects.toMatchObject(locked);
        await expect(
            scopes.saver.save(ctx, { ...changed, purpose: 'other' }),
        ).rejects.toMatchObject(locked);
    });

    it('takes counterparty scopes only', async () => {
        await expect(
            scopes.saver.save(ctx, {
                ...input([crit('partner.member', 'in', ['1'])]),
                subjectType: 'partner',
            }),
        ).rejects.toMatchObject({ code: 'SCOPE_OWNER_MISMATCH' });
    });
});

describe('scope of a renewal', () => {
    const renew = async (): Promise<string> => {
        await scopes.db.query(`UPDATE discount_grant_request SET "ruleErpId" = 'portal-old'`);
        const { uuid } = await file('draft');
        await adapter.inherit(ctxWith(), 'portal-old', uuid);
        return uuid;
    };
    const reaches = async (uuid: string, counterparty: string): Promise<boolean> =>
        !(await adapter.outside(ctx, [uuid], counterparty)).has(uuid);

    it('starts with a copy of the previous scope, copied without the right to manage it', async () => {
        await scopes.saver.save(ctx, input());
        const renewal = await renew();
        expect(await reaches(renewal, '1')).toBe(true);
        expect(await reaches(renewal, '3')).toBe(false);
        await scopes.saver.save(ctx, {
            ...input([crit('counterparty.partner', 'in', ['2'])]),
            ownerUuid: renewal,
            expectedVersion: 1,
        });
        expect(await reaches(renewal, '3')).toBe(true);
        expect(await outside('3')).toBe(true);
    });

    it('keeps the fixed list of a frozen scope', async () => {
        const saved = await scopes.saver.save(ctx, input());
        await scopes.freezer.freeze(ctx, saved.uuid);
        const renewal = await renew();
        await scopes.db.query(`UPDATE partner_counterparty SET "partnerId" = 1`);
        expect(await reaches(renewal, '1')).toBe(true);
        expect(await reaches(renewal, '3')).toBe(false);
    });

    it('stays without a scope when the previous terms had none', async () => {
        const renewal = await renew();
        expect(await reaches(renewal, '3')).toBe(true);
    });
});

describe('owners and attachment', () => {
    it('is closed for an owner type nobody answers for', async () => {
        await expect(
            scopes.saver.save(ctx, { ...input(), ownerType: 'something-new' }),
        ).rejects.toMatchObject(locked);
    });

    it('is attached to a marketing activity as it is created and never edited after', async () => {
        const activity = randomUUID();
        const [{ id }] = await scopes.db.query(`SELECT id FROM discount_grant_request`);
        const [{ id: activityId }] = await scopes.db.query(
            `INSERT INTO marketing_activity (uuid) VALUES ($1) RETURNING id`,
            [activity],
        );
        const [{ id: entryId }] = await scopes.db.query(
            `INSERT INTO discount_registry_entry ("grantRequestId") VALUES ($1) RETURNING id`,
            [String(id)],
        );
        await scopes.db.query(
            `INSERT INTO marketing_activity_mechanic ("activityId", "registryEntryId") VALUES ($1, $2)`,
            [activityId, entryId],
        );
        const document = { ownerType: 'marketing-activity', ownerUuid: activity } as const;
        const chosen = { operator: 'AND', criteria: input().tree.criteria };
        await expect(adapter.attach(ctxWith(), document, chosen)).rejects.toThrow();
        await adapter.attach(ctx, document, chosen);
        expect(await outside('1')).toBe(false);
        expect(await outside('3')).toBe(true);
        await expect(
            scopes.saver.save(ctx, {
                ...document,
                subjectType: 'counterparty',
                tree: tree([crit('counterparty.partner', 'in', ['2'])]),
                expectedVersion: 1,
            }),
        ).rejects.toMatchObject(locked);
    });
});
