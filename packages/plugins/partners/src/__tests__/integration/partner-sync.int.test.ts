import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerComponentService } from '../../sync/partner-component.service';
import { PartnerEnsureService } from '../../sync/partner-ensure.service';
import { PartnerSyncService } from '../../sync/partner-sync.service';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: the sync scans the configured group subtree in id order and is safe to run twice.
let f: PartnerFixture;
let sync: PartnerSyncService;
const config = { group: POPULATION_GROUP as string | null, interval: 15 };

beforeAll(async () => {
    f = await createPartnerFixture('partners_sync');
    const settings = {
        read: async () => ({ groupErpId: config.group, intervalMinutes: config.interval }),
    } as never;
    const ensure = new PartnerEnsureService(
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
    sync = new PartnerSyncService(f.connection, settings, ensure, f.log);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `TRUNCATE "counterparty_erp" RESTART IDENTITY;
         INSERT INTO counterparty_group_erp ("erpId", "name", "parentId") VALUES
         ('leaf', 'leaf', '${POPULATION_GROUP}'), ('elsewhere', 'elsewhere', NULL)`,
    );
    config.group = POPULATION_GROUP;
    config.interval = 15;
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
const placed = async (group: string, inn?: string | null): Promise<number> => {
    const id = await managed(`Org ${group}`);
    await sql('UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1', [id, group]);
    if (inn !== undefined) await sql('UPDATE counterparty SET inn = $2 WHERE id = $1', [id, inn]);
    return id;
};
const linked = async (): Promise<number[]> =>
    (
        await sql<{ counterpartyId: number }>(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "validTo" IS NULL ORDER BY 1',
        )
    ).map(r => r.counterpartyId);
const aged = (): Promise<unknown> =>
    sql(`UPDATE partner_structure_log SET "createdAt" = "createdAt" - interval '20 minutes'`);
const runRows = (): Promise<unknown[]> =>
    sql(
        `SELECT id FROM partner_structure_log WHERE operation = 'populate-sync' AND reason = 'sync-run'`,
    );

describe('incremental partner sync', () => {
    it('is off until the group is configured', async () => {
        await placed(POPULATION_GROUP);
        config.group = null;
        expect(await sync.run(f.ctx)).toMatchObject({ ran: false, scanned: 0 });
        expect(await linked()).toEqual([]);
    });

    it('skips an inactive counterparty, so a closed link is not made again', async () => {
        const active = await placed(POPULATION_GROUP);
        const inactive = await placed(POPULATION_GROUP);
        await f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [
            inactive,
        ]);
        await sync.run(f.ctx);
        expect(await linked()).toEqual([active]);
    });

    it('creates partners for the group subtree with a valid tax id and nothing else', async () => {
        const top = await placed(POPULATION_GROUP);
        const leaf = await placed('leaf');
        await placed('elsewhere');
        await placed('leaf', null);
        await placed('leaf', '1111111111');
        const result = await sync.run(f.ctx);
        expect(result).toMatchObject({ ran: true, created: 2, joined: 0, flagged: 0, failed: 0 });
        expect(await linked()).toEqual([top, leaf]);
        expect(await runRows()).toHaveLength(1);
    });

    it('is safe to run twice: the second run changes nothing and is gated by the interval', async () => {
        await placed('leaf');
        await sync.run(f.ctx);
        const gated = await sync.run(f.ctx);
        expect(gated.ran).toBe(false);
        await aged();
        const later = await sync.run(f.ctx);
        expect(later).toMatchObject({ ran: true, created: 0, joined: 0 });
        expect((await sql('SELECT id FROM partner')).length).toBe(1);
        expect(await runRows()).toHaveLength(1);
    });

    it('picks up a counterparty that arrives later and joins it to its component', async () => {
        const first = await placed('leaf', '7700005555');
        await sync.run(f.ctx);
        const second = await placed('leaf', '77-00005555');
        await aged();
        const result = await sync.run(f.ctx);
        expect(result).toMatchObject({ created: 0, joined: 1 });
        const rows = await sql<{ partnerId: number }>(
            'SELECT "partnerId" FROM partner_counterparty WHERE "validTo" IS NULL',
        );
        expect(new Set(rows.map(r => r.partnerId)).size).toBe(1);
        expect(await linked()).toEqual([first, second]);
    });

    it('leaves a counterparty claimed by two partners flagged and unlinked, without a repeat entry', async () => {
        const a = await placed('leaf', '7700001001');
        const b = await placed('leaf', '7700001002');
        await sync.run(f.ctx);
        const c = await placed('leaf', '7700001001');
        await sql('UPDATE counterparty SET inn = $2 WHERE id = $1', [b, '7700001001']);
        await sql('UPDATE counterparty SET inn = $2 WHERE id = $1', [c, '7700001001']);
        await aged();
        const result = await sync.run(f.ctx);
        expect(result).toMatchObject({ created: 0, flagged: 1 });
        expect(await linked()).toEqual([a, b]);
        const logged = (await sql('SELECT id FROM partner_structure_log')).length;
        await aged();
        await sync.run(f.ctx);
        expect((await sql('SELECT id FROM partner_structure_log')).length).toBe(logged);
    });

    it('bounds one run by writes and a later run continues', async () => {
        for (let i = 0; i < 5; i++) await placed('leaf');
        const limits = { scan: 100, write: 3 };
        const first = await sync.run(f.ctx, limits);
        expect(first.created).toBe(3);
        await aged();
        const next = await sync.run(f.ctx, limits);
        expect(next.created).toBe(2);
        expect((await linked()).length).toBe(5);
    });

    it('bounds one run by scanned counterparties, so stuck ones cannot loop forever', async () => {
        for (let i = 0; i < 5; i++) await placed('leaf');
        const result = await sync.run(f.ctx, { scan: 2, write: 100 });
        expect(result.scanned).toBe(2);
    });

    it('does not let flagged or oversized components block later counterparties', async () => {
        const a = await placed('leaf', '7700002001');
        const b = await placed('leaf', '7700002002');
        await sync.run(f.ctx);
        for (const tax of ['7700002001', '7700002001']) await placed('leaf', tax);
        await sql('UPDATE counterparty SET inn = $2 WHERE id = $1', [b, '7700002001']);
        await aged();
        await sync.run(f.ctx);
        const fresh = await placed('leaf', '7700002999');
        await aged();
        const result = await sync.run(f.ctx, { scan: 1, write: 100 });
        expect(result).toMatchObject({ scanned: 1, created: 1 });
        expect(await linked()).toContain(fresh);
        expect(await linked()).toContain(a);
    });

    it('creates nothing for a counterparty without a manager, counts it and does not starve the scan', async () => {
        const orphan = await f.counterparty('Orphan');
        await sql('UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1', [orphan, 'leaf']);
        const owned = await placed('leaf', '7700003001');
        const first = await sync.run(f.ctx, { scan: 1, write: 100 });
        expect(first).toMatchObject({ scanned: 1, created: 0, skippedNoManager: 1 });
        await aged();
        const second = await sync.run(f.ctx, { scan: 1, write: 100 });
        expect(second).toMatchObject({ scanned: 1, created: 1, skippedNoManager: 0 });
        expect(await linked()).toEqual([owned]);
        expect((await sql('SELECT id FROM partner')).length).toBe(1);
    });

    it('retries a counterparty without a manager after a day and creates once it has an owner', async () => {
        const orphan = await f.counterparty('Orphan');
        await sql('UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1', [orphan, 'leaf']);
        await sync.run(f.ctx);
        await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [orphan]);
        await aged();
        expect(await sync.run(f.ctx)).toMatchObject({ created: 0, scanned: 0 });
        await sql(`UPDATE partner_structure_log SET "createdAt" = "createdAt" - interval '2 days'`);
        expect(await sync.run(f.ctx)).toMatchObject({ created: 1 });
        expect(await linked()).toEqual([orphan]);
    });

    it('keeps one no-manager row per ownerless component, refreshed in place across passes', async () => {
        const ids: number[] = [];
        for (const tax of ['7700004001', '7700004002', '7700004003']) {
            const id = await f.counterparty(`Orphan ${tax}`);
            await sql('UPDATE counterparty SET "erpGroupLabel" = $2, inn = $3 WHERE id = $1', [
                id,
                'leaf',
                tax,
            ]);
            ids.push(id);
        }
        const rows = (): Promise<Array<{ id: number; createdAt: Date }>> =>
            sql(
                `SELECT id, "createdAt" FROM partner_structure_log
                 WHERE reason = 'sync-no-manager' ORDER BY id`,
            );
        expect(await sync.run(f.ctx)).toMatchObject({ skippedNoManager: 3, created: 0 });
        const first = await rows();
        expect(first).toHaveLength(3);
        await aged();
        expect(await sync.run(f.ctx)).toMatchObject({ scanned: 0 });
        await sql(`UPDATE partner_structure_log SET "createdAt" = "createdAt" - interval '2 days'`);
        expect(await sync.run(f.ctx)).toMatchObject({ skippedNoManager: 3 });
        const second = await rows();
        expect(second.map(r => r.id)).toEqual(first.map(r => r.id));
        expect(
            await sql(
                `SELECT id FROM partner_structure_log
                 WHERE reason = 'sync-no-manager' AND "createdAt" > now() - interval '1 minute'`,
            ),
        ).toHaveLength(3);
        await sql(`UPDATE counterparty SET "assignedManagerId" = '1' WHERE id = $1`, [ids[0]]);
        await sql(`UPDATE partner_structure_log SET "createdAt" = "createdAt" - interval '2 days'`);
        expect(await sync.run(f.ctx)).toMatchObject({ created: 1, skippedNoManager: 2 });
        expect(await rows()).toHaveLength(3);
    });
});
