import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerSyncAdminService } from '../../sync/partner-sync-admin.service';
import { PartnerSyncSettingsService } from '../../sync/partner-sync-settings.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the settings write validates the group under a lock and the read reflects the stored state.
let f: PartnerFixture;
let admin: PartnerSyncAdminService;

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);

beforeAll(async () => {
    f = await createPartnerFixture('partners_sync_settings');
    await sql(`CREATE TABLE global_settings (
        id serial PRIMARY KEY,
        "customFieldsPartnersyncgrouperpid" varchar,
        "customFieldsPartnersyncintervalminutes" int DEFAULT 15)`);
    const settings = new PartnerSyncSettingsService({
        getSettings: async () => {
            const [row] = await sql<{ g: string | null; m: number | null }>(
                `SELECT "customFieldsPartnersyncgrouperpid" AS g,
                        "customFieldsPartnersyncintervalminutes" AS m FROM global_settings`,
            );
            return {
                customFields: { partnerSyncGroupErpId: row.g, partnerSyncIntervalMinutes: row.m },
            };
        },
    } as never);
    admin = new PartnerSyncAdminService(f.connection, settings);
});
beforeEach(async () => {
    await f.reset();
    await sql(`TRUNCATE global_settings RESTART IDENTITY`);
    await sql(`INSERT INTO global_settings DEFAULT VALUES`);
    await sql(
        `TRUNCATE counterparty_group_erp RESTART IDENTITY;
         INSERT INTO counterparty_group_erp ("erpId", "name", "parentId", "isDeleted") VALUES
         ('top', 'Top', NULL, false), ('mid', 'Middle', 'top', false),
         ('leaf', 'Leaf', 'mid', false), ('gone', 'Gone', NULL, true)`,
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner sync settings', () => {
    it('reads as off with the default interval before anything is set', async () => {
        expect(await admin.view(f.ctx)).toEqual({
            group: null,
            intervalMinutes: 15,
            enabled: false,
            lastRun: null,
        });
    });

    it('stores a valid group and interval and reads the name and the ancestor path', async () => {
        const view = await admin.set(f.ctx, 'leaf', 30);
        expect(view).toMatchObject({
            enabled: true,
            intervalMinutes: 30,
            group: { erpId: 'leaf', name: 'Leaf', path: 'Top › Middle' },
        });
        expect((await admin.view(f.ctx)).group?.path).toBe('Top › Middle');
    });

    it('gives a root group an empty path', async () => {
        expect((await admin.set(f.ctx, 'top', null)).group).toEqual({
            erpId: 'top',
            name: 'Top',
            path: '',
        });
    });

    it.each(['missing', 'gone'])('refuses the %s group and changes nothing', async group => {
        await admin.set(f.ctx, 'top', 20);
        await expect(admin.set(f.ctx, group, 40)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_SYNC_GROUP_UNKNOWN' },
        });
        expect(await admin.view(f.ctx)).toMatchObject({
            enabled: true,
            intervalMinutes: 20,
            group: { erpId: 'top' },
        });
    });

    it.each([4, 0, -1, 1441])('refuses the interval %d and changes nothing', async minutes => {
        await admin.set(f.ctx, 'top', 20);
        await expect(admin.set(f.ctx, 'leaf', minutes)).rejects.toMatchObject({
            extensions: { code: 'PARTNER_SYNC_INTERVAL_INVALID' },
        });
        expect(await admin.view(f.ctx)).toMatchObject({
            intervalMinutes: 20,
            group: { erpId: 'top' },
        });
    });

    it('accepts the interval bounds', async () => {
        expect((await admin.set(f.ctx, null, 5)).intervalMinutes).toBe(5);
        expect((await admin.set(f.ctx, null, 1440)).intervalMinutes).toBe(1440);
    });

    it('clears the group and keeps the interval when the interval is omitted', async () => {
        await admin.set(f.ctx, 'leaf', 45);
        const view = await admin.set(f.ctx, null, null);
        expect(view).toMatchObject({ enabled: false, group: null, intervalMinutes: 45 });
    });

    it('keeps the stored interval when only a group is given', async () => {
        await admin.set(f.ctx, 'top', 25);
        expect((await admin.set(f.ctx, 'mid', null)).intervalMinutes).toBe(25);
    });

    it('leaves one consistent pair when two writers race', async () => {
        await Promise.all([admin.set(f.ctx, 'top', 10), admin.set(f.ctx, 'leaf', 20)]);
        const view = await admin.view(f.ctx);
        const pair = `${view.group?.erpId}:${view.intervalMinutes}`;
        expect(['top:10', 'leaf:20']).toContain(pair);
    });

    it('reports the latest sync run with the written and still flagged counts', async () => {
        const [a, b] = [await f.counterparty('A'), await f.counterparty('B')];
        await sql(
            `INSERT INTO partner_structure_log (uuid, operation, reason, "effectiveDate", "partnerIds", "counterpartyIds")
             VALUES (gen_random_uuid(), 'populate-sync', 'sync-run', current_date, '{}', '{}'),
                    (gen_random_uuid(), 'populate-sync', 'sync-run', current_date, '{}', ARRAY[${a}, ${b}])`,
        );
        const view = await admin.view(f.ctx);
        expect(view.lastRun).toMatchObject({ written: 2, flagged: 0 });
        expect(view.lastRun?.at).toBeInstanceOf(Date);
    });
});
