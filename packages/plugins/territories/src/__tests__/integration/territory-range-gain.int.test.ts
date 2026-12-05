import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { dropTestSchema, PRODUCT_MANUFACTURER_COLUMN, type ProductRuleInput } from 'shared';

import { todayIso } from '../../date-rules';
import { firstDayOfNextMonth } from '../../effective-date.rules';
import { createFixture, type Fixture } from './fixture';
import { transferHelpers } from './transfer-helpers';

// Real Postgres: the gain is a multirange difference, the channel lock and the exclusion constraint guard the write.
let f: Fixture;
let a: number;
let b: number;
let cp: number;
let bolt: number;
let late: number;

const NEXT = firstDayOfNextMonth(todayIso());
const brand = (manufacturerId: number): ProductRuleInput => ({
    exclude: false,
    filter: { manufacturerIds: [manufacturerId] },
    validTo: null,
});
const rows = (sql: string, params: unknown[] = []): Promise<Array<Record<string, unknown>>> =>
    f.dataSource.query(sql, params);
const holds = async (territoryId: number, productId: number, day: string): Promise<boolean> =>
    (
        await rows(
            `SELECT 1 FROM territory_product_range WHERE "territoryId" = $1 AND "productId" = $2
             AND "validFrom" <= $3::date AND ("validTo" IS NULL OR "validTo" > $3::date)`,
            [territoryId, productId, day],
        )
    ).length > 0;
const snapshot = async (): Promise<string> =>
    JSON.stringify([
        await rows(`SELECT * FROM territory_product_range ORDER BY id`),
        await rows(`SELECT * FROM territory_counterparty_product ORDER BY id`),
        await rows(`SELECT * FROM territory_range_gain_application ORDER BY id`),
    ]);
const reclassify = (productId: number, manufacturerId: number): Promise<unknown> =>
    f.dataSource.query(`UPDATE product SET "${PRODUCT_MANUFACTURER_COLUMN}" = $2 WHERE id = $1`, [
        productId,
        manufacturerId,
    ]);
const openGains = (): Promise<Array<Record<string, unknown>>> =>
    rows(
        `SELECT "territoryId", "productCount" FROM territory_product_violation
         WHERE type = 'gain' AND status = 'open'`,
    );
const previewed = async (territoryId: number) => {
    const { effectiveDate, confirmation } = await f.rangeGains.preview(f.ctx, territoryId, {});
    return { effectiveDate, confirmation };
};
const apply = async (territoryId: number) =>
    f.rangeGains.apply(f.ctx, territoryId, await previewed(territoryId));
const refusedAsChanged = { extensions: { code: 'TERRITORY_RANGE_GAIN_CHANGED' } };

beforeAll(async () => {
    f = await createFixture('territories_range_gain');
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        `SELECT setval(pg_get_serial_sequence('sales_channel', 'id'), 446800, false)`,
    );
    await f.dataSource.query(
        `INSERT INTO "administrator" ("id", "customFieldsErpid") VALUES (1, 'erp-1'), (2, 'erp-2')`,
    );
    a = Number((await f.territory('Territory A', 'dept-1', 'b2b', '1', 'product')).id);
    b = Number((await f.territory('Territory B', 'dept-1', 'b2b', '2', 'product')).id);
    cp = Number((await f.counterparty(true, 'dept-1')).id);
    bolt = await f.product('Bolt', 10);
    late = await f.product('Late bolt', 77);
    await f.dataSource.query(`UPDATE product SET "customFieldsExternalid" = 'p-' || id`);
    await f.members.add(f.ctx, a, [cp], '2026-01-01');
    await f.productRules.set(f.ctx, a, [brand(10)], '2026-01-01');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('a reclassification gain', () => {
    it('is a violation and a preview from the next boundary, and nothing is written by either', async () => {
        await reclassify(late, 10);
        const before = await snapshot();
        await f.detection.runAll(f.ctx);
        expect(await openGains()).toEqual([{ territoryId: a, productCount: 1 }]);
        const preview = await f.rangeGains.preview(f.ctx, a, {});
        expect(preview).toMatchObject({
            effectiveDate: NEXT,
            productCount: 1,
            conflictCount: 0,
            totalItems: 1,
        });
        expect(preview.items.map(i => i.id)).toEqual([String(late)]);
        expect(await snapshot()).toBe(before);
        expect(f.sent).toEqual([]);
    });

    it('is applied from the next boundary only, recorded, and resolves its violation', async () => {
        await reclassify(late, 10);
        await f.detection.runAll(f.ctx);
        await expect(apply(a)).resolves.toEqual({ effectiveDate: NEXT, productCount: 1 });
        expect(await holds(a, late, todayIso())).toBe(false);
        expect(await holds(a, late, NEXT)).toBe(true);
        expect(await holds(a, bolt, todayIso())).toBe(true);
        expect(await openGains()).toEqual([]);
        const slices = await rows(
            `SELECT "validFrom"::text AS "from" FROM territory_counterparty_product WHERE "productId" = $1`,
            [late],
        );
        expect(slices).toEqual([{ from: NEXT }]);
        const changes = await rows(
            `SELECT "effectiveFrom"::text AS "from", "productIds" FROM territory_range_change
             WHERE $1 = ANY("productIds") AND "effectiveFrom" = $2::date`,
            [late, NEXT],
        );
        expect(changes).toEqual([{ from: NEXT, productIds: [late] }]);
        expect(
            await rows(`SELECT "territoryId", "productIds" FROM territory_range_gain_application`),
        ).toEqual([{ territoryId: a, productIds: [late] }]);
        await expect(apply(a)).rejects.toMatchObject({
            extensions: { code: 'TERRITORY_RANGE_GAIN_NOTHING' },
        });
    });

    it('never starts inside an approved plan period', async () => {
        await reclassify(late, 10);
        const early = await previewed(a);
        f.state.planEnd = '2099-03-31';
        await expect(f.rangeGains.apply(f.ctx, a, early)).rejects.toMatchObject(refusedAsChanged);
        await apply(a);
        expect(await holds(a, late, '2099-03-31')).toBe(false);
        expect(await holds(a, late, '2099-04-01')).toBe(true);
    });

    it('writes nothing when one product replaced another since the preview', async () => {
        const other = await f.product('Other bolt', 88);
        await reclassify(late, 10);
        const seen = await previewed(a);
        await reclassify(late, 77);
        await reclassify(other, 10);
        const now = await f.rangeGains.preview(f.ctx, a, {});
        expect(now.productCount).toBe(1);
        expect(now.confirmation).not.toBe(seen.confirmation);
        const before = await snapshot();
        await expect(f.rangeGains.apply(f.ctx, a, seen)).rejects.toMatchObject(refusedAsChanged);
        expect(await snapshot()).toBe(before);
        await apply(a);
        expect(await holds(a, other, NEXT)).toBe(true);
        expect(await holds(a, late, NEXT)).toBe(false);
    });

    it('writes nothing when a customer holds the product in another territory', async () => {
        await f.members.add(f.ctx, b, [cp], '2026-01-01');
        await f.productRules.set(f.ctx, b, [brand(77)], '2026-01-01');
        await f.dataSource.query(
            `INSERT INTO territory_product_rule (uuid, "territoryId", exclude, "validFrom", filter)
             VALUES (gen_random_uuid(), $1, false, '2026-01-01', $2)`,
            [a, JSON.stringify({ productIds: [late] })],
        );
        expect((await f.rangeGains.preview(f.ctx, a, {})).conflictCount).toBe(1);
        const before = await snapshot();
        await expect(apply(a)).rejects.toThrow();
        expect(await snapshot()).toBe(before);
    });

    it('writes nothing when the recheck of the violation fails', async () => {
        await reclassify(late, 10);
        await f.detection.runAll(f.ctx);
        const before = await snapshot();
        const recheck = vi
            .spyOn(f.detection, 'detect')
            .mockRejectedValueOnce(new Error('recheck failed'));
        try {
            await expect(apply(a)).rejects.toThrow('recheck failed');
        } finally {
            recheck.mockRestore();
        }
        expect(await snapshot()).toBe(before);
        expect(await openGains()).toHaveLength(1);
    });

    it('leaves a lost product in the saved range', async () => {
        await reclassify(late, 10);
        await reclassify(bolt, 99);
        await apply(a);
        expect(await holds(a, bolt, NEXT)).toBe(true);
    });

    it('is applied once by two concurrent writers', async () => {
        await reclassify(late, 10);
        const seen = await previewed(a);
        const results = await Promise.allSettled([
            f.rangeGains.apply(f.ctx, a, seen),
            f.rangeGains.apply(f.ctx, a, seen),
        ]);
        expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected']);
        expect(
            await rows(`SELECT 1 FROM territory_product_range WHERE "productId" = $1`, [late]),
        ).toHaveLength(1);
    });

    it('is not applied outside the territory scope', async () => {
        await reclassify(late, 10);
        const seen = await previewed(a);
        f.state.scope = { kind: 'none' } as never;
        const before = await snapshot();
        await expect(f.rangeGains.apply(f.ctx, a, seen)).rejects.toThrow();
        await expect(f.rangeGains.preview(f.ctx, a, {})).rejects.toThrow();
        expect(await snapshot()).toBe(before);
    });

    it('lists the territories of a head with samples no longer than the count', async () => {
        await reclassify(late, 10);
        await f.detection.runAll(f.ctx);
        expect(await f.gainFeed.recipients(f.ctx)).toEqual(['erp-1']);
        const items = await f.gainFeed.listForRecipient(f.ctx, 'erp-1');
        expect(items).toEqual([
            expect.objectContaining({
                territoryName: 'Territory A',
                productCount: 1,
                sampleProducts: ['Late bolt'],
            }),
        ]);
        await apply(a);
        expect(await f.gainFeed.recipients(f.ctx)).toEqual([]);
        expect(await f.gainFeed.listForRecipient(f.ctx, 'erp-1')).toEqual([]);
    });
});

describe('the recipient of a head without an ERP id', () => {
    beforeEach(async () => {
        await f.dataSource.query(`UPDATE "administrator" SET "customFieldsErpid" = NULL`);
        await reclassify(late, 10);
        await f.detection.runAll(f.ctx);
    });

    it('is the single top of the hierarchy', async () => {
        await f.dataSource.query(
            `INSERT INTO "employee_manager" ("erpId", "absenceReason")
             VALUES ('erp-top', 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW')`,
        );
        expect(await f.gainFeed.recipients(f.ctx)).toEqual(['erp-top']);
    });

    it('is nobody without a single top, and the territory is named in a warning', async () => {
        const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        try {
            expect(await f.gainFeed.recipients(f.ctx)).toEqual([]);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining(`(territories ${a})`));
        } finally {
            warn.mockRestore();
        }
    });
});

describe('a transfer after a gain', () => {
    const { statusOf, approve } = transferHelpers(() => f);

    it.each(['source', 'target'] as const)(
        'is blocked by an unapplied gain of the %s and passes once it is applied',
        async side => {
            await f.productRules.set(f.ctx, b, [brand(20)], '2026-01-01');
            const gaining = side === 'source' ? a : b;
            await reclassify(late, side === 'source' ? 10 : 20);
            const input = {
                fromTerritoryId: String(a),
                toTerritoryId: String(b),
                selection: [{ productIds: [bolt] }],
            };
            const blocked = await f.productTransfers.preview(f.ctx, input);
            expect(blocked.blockers.map(x => x.code)).toContain(
                side === 'source' ? 'source_drift' : 'target_extra',
            );
            await apply(gaining);
            expect((await f.productTransfers.preview(f.ctx, input)).blockers).toEqual([]);
            const request = await f.productTransfers.create(f.ctx, { ...input, reason: 'Move' });
            await f.transfers.submit(f.ctx, Number(request.id));
            await approve(Number(request.id));
            expect(await statusOf(Number(request.id))).toBe('approved');
            expect(await holds(b, bolt, NEXT)).toBe(true);
            expect(await holds(gaining, late, NEXT)).toBe(true);
        },
    );
});
