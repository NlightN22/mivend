import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CounterpartyErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerComponentService } from '../../sync/partner-component.service';
import { ENSURE_BATCH_MAX, PartnerEnsureService } from '../../sync/partner-ensure.service';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: one partner per component, joins by tax id and head, no merge, no creation outside the rules.
let f: PartnerFixture;
let ensure: PartnerEnsureService;
const config = { group: POPULATION_GROUP as string | null };

beforeAll(async () => {
    f = await createPartnerFixture('partners_ensure');
    const settings = {
        read: async () => ({ groupErpId: config.group, intervalMinutes: 15 }),
    } as never;
    ensure = new PartnerEnsureService(
        f.connection,
        f.numbering,
        f.scopes,
        f.owners,
        f.links,
        f.log,
        settings,
        new PartnerComponentService(f.connection),
        f.credit,
    );
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "counterparty_erp" RESTART IDENTITY');
    config.group = POPULATION_GROUP;
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);
const managed = async (name: string): Promise<number> => {
    const id = await f.counterparty(name);
    await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [id]);
    return id;
};
const setTax = (id: number, inn: string | null): Promise<unknown> =>
    sql('UPDATE counterparty SET inn = $2 WHERE id = $1', [id, inn]);
const erpIdOf = async (id: number): Promise<string> =>
    (await sql<{ erpId: string }>('SELECT "erpId" FROM counterparty WHERE id = $1', [id]))[0].erpId;
const head = async (child: number, parent: number): Promise<void> => {
    await f.dataSource.getRepository(CounterpartyErp).save({
        erpId: await erpIdOf(child),
        name: 'm',
        holdingErpId: await erpIdOf(parent),
    } as never);
};
const partners = (): Promise<Array<Record<string, unknown>>> =>
    sql('SELECT * FROM partner ORDER BY id');
const openLinks = (): Promise<Array<{ counterpartyId: number; partnerId: number }>> =>
    sql(
        'SELECT "counterpartyId", "partnerId" FROM partner_counterparty WHERE "validTo" IS NULL ORDER BY "counterpartyId"',
    );
const logs = (): Promise<Array<{ reason: string }>> =>
    sql(`SELECT reason FROM partner_structure_log WHERE operation = 'populate-sync' ORDER BY id`);
const withPartner = async (name: string): Promise<{ id: number; partnerId: number }> => {
    const id = await managed(name);
    const created = await ensure.ensurePartnerForCounterparty(f.ctx, id);
    if (created.status !== 'created') throw new Error('fixture partner not created');
    return { id, partnerId: created.partnerId };
};

describe('ensure partner for a counterparty', () => {
    it('creates once and returns the same partner on a repeat', async () => {
        const id = await managed('Alpha');
        const first = await ensure.ensurePartnerForCounterparty(f.ctx, id);
        expect(first).toMatchObject({ status: 'created', linkedCounterpartyIds: [id] });
        const second = await ensure.ensurePartnerForCounterparty(f.ctx, id);
        expect(second).toEqual({
            status: 'existing',
            partnerId: (first as { partnerId: number }).partnerId,
        });
        expect(await partners()).toHaveLength(1);
        expect(await openLinks()).toHaveLength(1);
        expect(await logs()).toHaveLength(1);
    });

    it('joins the partner of a counterparty with the same normalized tax id', async () => {
        const a = await withPartner('A');
        const b = await managed('B');
        await setTax(a.id, '77-00001111');
        await setTax(b, '7700001111');
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, b);
        expect(result).toEqual({ status: 'joined', partnerId: a.partnerId });
        expect((await openLinks()).map(l => l.partnerId)).toEqual([a.partnerId, a.partnerId]);
        expect(await partners()).toHaveLength(1);
    });

    it('joins the partner of the head counterparty, also a deeper chain', async () => {
        const a = await withPartner('A');
        const b = await managed('B');
        const c = await managed('C');
        await head(b, a.id);
        await head(c, b);
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, c)).toEqual({
            status: 'joined',
            partnerId: a.partnerId,
        });
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual([a.id, b, c]);
    });

    it('takes the unlinked members of the component along, as the population does', async () => {
        const a = await managed('Head');
        const b = await managed('Child');
        await head(b, a);
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, b);
        expect(result).toMatchObject({ status: 'created', linkedCounterpartyIds: [a, b] });
        expect((await partners())[0]).toMatchObject({ name: 'Head' });
    });

    it('merges nothing and creates nothing when two partners claim the counterparty', async () => {
        const a = await withPartner('A');
        const b = await withPartner('B');
        const c = await managed('C');
        await head(c, a.id);
        await setTax(c, '7700009999');
        await setTax(b.id, '7700009999');
        const result = await ensure.ensurePartnerForCounterparty(f.ctx, c);
        expect(result).toEqual({
            status: 'review',
            partnerIds: [a.partnerId, b.partnerId],
            newlyFlagged: true,
        });
        expect(await partners()).toHaveLength(2);
        expect((await partners()).map(p => p.reviewReason)).toEqual([
            'sync-conflict',
            'sync-conflict',
        ]);
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual([a.id, b.id]);
        const before = (await logs()).length;
        await ensure.ensurePartnerForCounterparty(f.ctx, c);
        expect(await logs()).toHaveLength(before);
    });

    it('keeps an oversized review of a partner it flags', async () => {
        const a = await withPartner('A');
        const b = await withPartner('B');
        await sql(`UPDATE partner SET "reviewReason" = 'oversized' WHERE id = $1`, [a.partnerId]);
        const c = await managed('C');
        await head(c, a.id);
        await setTax(c, '7700008888');
        await setTax(b.id, '7700008888');
        await ensure.ensurePartnerForCounterparty(f.ctx, c);
        expect((await partners()).map(p => p.reviewReason)).toEqual(['oversized', 'sync-conflict']);
    });

    it('creates no partner for an ineligible counterparty', async () => {
        const outside = await managed('Outside');
        await sql(`UPDATE counterparty SET "erpGroupLabel" = 'other' WHERE id = $1`, [outside]);
        const noTax = await managed('NoTax');
        await setTax(noTax, null);
        const badTax = await managed('BadTax');
        await setTax(badTax, '1111111111');
        const ok = await managed('Ok');
        const reasons = await Promise.all(
            [outside, noTax, badTax, 999999].map(id =>
                ensure.ensurePartnerForCounterparty(f.ctx, id),
            ),
        );
        expect(reasons).toEqual([
            { status: 'not-eligible', reason: 'outside-group' },
            { status: 'not-eligible', reason: 'no-valid-tax-id' },
            { status: 'not-eligible', reason: 'no-valid-tax-id' },
            { status: 'not-eligible', reason: 'not-found' },
        ]);
        config.group = null;
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, ok)).toEqual({
            status: 'not-eligible',
            reason: 'sync-not-configured',
        });
        expect(await partners()).toHaveLength(0);
    });

    it('does not link an ineligible counterparty that shares the tax id or head', async () => {
        const a = await managed('A');
        const outside = await managed('Outside');
        await sql(`UPDATE counterparty SET "erpGroupLabel" = 'other' WHERE id = $1`, [outside]);
        await setTax(outside, '7700000001');
        await setTax(a, '7700000001');
        await ensure.ensurePartnerForCounterparty(f.ctx, a);
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual([a]);
    });

    it('creates a partner for a manager inside the scope and none for one outside it or none at all', async () => {
        const mine = await managed('Mine');
        const foreign = await managed('Foreign');
        const orphan = await f.counterparty('Orphan');
        await sql(`UPDATE counterparty SET "assignedManagerId" = '5' WHERE id = $1`, [mine]);
        await sql(`UPDATE counterparty SET "assignedManagerId" = '9' WHERE id = $1`, [foreign]);
        f.state.scope = { kind: 'department', administratorId: 5, teamManagerIds: ['6'] };
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, mine)).toMatchObject({
            status: 'created',
        });
        const refusal = { status: 'not-eligible', reason: 'no-manager' };
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, foreign)).toEqual(refusal);
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, orphan)).toEqual(refusal);
        const owners = await sql(
            `SELECT sp."administratorId" FROM partner_owner_assignment oa JOIN staff_position sp ON sp.id = oa."positionId"`,
        );
        expect(owners.map(o => o.administratorId)).toEqual(['5']);
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual([mine]);
    });

    it('refuses the whole component without a manager and logs it once, then creates after an owner appears', async () => {
        const a = await f.counterparty('A');
        const b = await f.counterparty('B');
        await setTax(b, '7700000001');
        await setTax(a, '7700000001');
        await ensure.ensureBatch(f.ctx, [a, b]);
        expect(await partners()).toHaveLength(0);
        expect((await logs()).filter(l => l.reason === 'sync-no-manager')).toHaveLength(1);
        await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [b]);
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, a)).toMatchObject({
            status: 'created',
            linkedCounterpartyIds: [a, b],
        });
    });

    it('joins an existing partner without needing a manager of its own', async () => {
        const first = await managed('First');
        const created = await ensure.ensurePartnerForCounterparty(f.ctx, first);
        const second = await f.counterparty('Second');
        await setTax(
            second,
            await sql<{ inn: string }>('SELECT inn FROM counterparty WHERE id = $1', [first]).then(
                r => r[0].inn,
            ),
        );
        expect(await ensure.ensurePartnerForCounterparty(f.ctx, second)).toEqual({
            status: 'joined',
            partnerId: (created as { partnerId: number }).partnerId,
        });
    });

    it('bounds a batch and survives a failing item', async () => {
        await expect(
            ensure.ensureBatch(
                f.ctx,
                Array.from({ length: ENSURE_BATCH_MAX + 1 }, (_, i) => i + 1),
            ),
        ).rejects.toThrow('Too many ids');
        const [a, b] = [await managed('A'), await managed('B')];
        const out = await ensure.ensureBatch(f.ctx, [b, a, a]);
        expect(out.map(o => [o.counterpartyId, o.outcome.status])).toEqual([
            [a, 'created'],
            [b, 'created'],
        ]);
    });
});

describe('concurrent callers', () => {
    it('one no-manager row when many callers refuse one ownerless component', async () => {
        const [a, b] = [await f.counterparty('A'), await f.counterparty('B')];
        await setTax(
            b,
            await sql<{ inn: string }>('SELECT inn FROM counterparty WHERE id = $1', [a]).then(
                r => r[0].inn,
            ),
        );
        await Promise.all(
            [a, b, a, b, a, b].map(id => ensure.ensurePartnerForCounterparty(f.ctx, id)),
        );
        expect((await logs()).filter(l => l.reason === 'sync-no-manager')).toHaveLength(1);
        expect(await partners()).toHaveLength(0);
    });

    it('one partner and one link when many callers ask for one counterparty', async () => {
        const id = await managed('Alpha');
        const results = await Promise.all(
            Array.from({ length: 6 }, () => ensure.ensurePartnerForCounterparty(f.ctx, id)),
        );
        expect(results.filter(r => r.status === 'created')).toHaveLength(1);
        expect(new Set(results.map(r => (r as { partnerId: number }).partnerId)).size).toBe(1);
        expect(await partners()).toHaveLength(1);
        expect(await openLinks()).toHaveLength(1);
    });

    it('one partner for two counterparties of one component asked at once', async () => {
        const a = await managed('A');
        const b = await managed('B');
        const c = await managed('C');
        await setTax(b, '7700000042');
        await setTax(a, '7700000042');
        await head(c, a);
        const results = await Promise.all(
            [a, b, c, b, a].map(id => ensure.ensurePartnerForCounterparty(f.ctx, id)),
        );
        expect(results.filter(r => r.status === 'created')).toHaveLength(1);
        expect(await partners()).toHaveLength(1);
        expect((await openLinks()).map(l => l.counterpartyId)).toEqual([a, b, c]);
    });

    it('keeps two unrelated counterparties on two partners', async () => {
        const a = await managed('A');
        const b = await managed('B');
        await Promise.all([a, b].map(id => ensure.ensurePartnerForCounterparty(f.ctx, id)));
        expect(await partners()).toHaveLength(2);
    });
});
