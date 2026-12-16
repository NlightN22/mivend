import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { PartnerSweepGuardService } from '../../sweep/partner-sweep-guard.service';
import { sweepExitCode } from '../../sweep/partner-sweeps-plan';
import { PartnerSweepsRunService } from '../../sweep/partner-sweeps-run.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { mk, useFixture } from './partner-structure-helpers';

// Real Postgres: the script's service path, a dry-run phase and stop rules ahead of every write.
let f: PartnerFixture;
let guard: PartnerSweepGuardService;
let runner: PartnerSweepsRunService;
const limits = { maxLinks: 200, maxPartners: 60 };

beforeAll(async () => {
    f = await createPartnerFixture('partners_sweeps_run');
    useFixture(f);
    guard = new PartnerSweepGuardService(f.connection);
    runner = new PartnerSweepsRunService(f.inactiveSweep, f.emptySweep, guard);
    f.emptyPort.register(async (ctx, partnerId, options) => {
        if (options.dryRun) return { decision: 'deactivated', detail: null };
        const done = await f.partnerDeactivation.retireEmpty(ctx, partnerId);
        return { decision: done ? 'deactivated' : 'skipped', detail: null };
    });
    await f.dataSource.query(
        `CREATE TABLE "order" (id serial PRIMARY KEY, "customerId" int, "customFieldsCounterpartyid" varchar, "orderPlacedAt" timestamp, state varchar);
         CREATE TABLE customer (id serial PRIMARY KEY, "customFieldsCounterpartyid" varchar);
         CREATE TABLE proforma_invoice (id serial PRIMARY KEY, "counterpartyId" int, status varchar)`,
    );
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(
        'TRUNCATE "order", customer, proforma_invoice, partner_structure_log RESTART IDENTITY',
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const setActive = (id: number, active: boolean): Promise<unknown> =>
    f.dataSource.query(`UPDATE counterparty SET "isActive" = $2 WHERE id = $1`, [id, active]);
const aged = (counterpartyId: number): Promise<unknown> =>
    f.dataSource
        .getRepository(PartnerCounterparty)
        .update({ counterpartyId }, { validFrom: '2020-01-01' });
const closeLink = (counterpartyId: number): Promise<unknown> =>
    f.dataSource
        .getRepository(PartnerCounterparty)
        .update({ counterpartyId }, { validTo: '2026-01-01' });
const openLinks = async (): Promise<number> =>
    (await f.dataSource.getRepository(PartnerCounterparty).find()).filter(l => l.validTo === null)
        .length;
const statuses = async (): Promise<string[]> =>
    (await f.dataSource.getRepository(Partner).find({ order: { id: 'ASC' } })).map(p => p.status);
const logRows = async (): Promise<number> =>
    (await f.dataSource.query(`SELECT count(*)::int AS n FROM partner_structure_log`))[0].n;

async function hiddenFixture(): Promise<{ linked: number; emptied: number; orphan: number }> {
    const linked = await mk('A');
    await aged(linked.cps[0]);
    await setActive(linked.cps[0], false);
    const emptied = await mk('B');
    await aged(emptied.cps[0]);
    await closeLink(emptied.cps[0]);
    await setActive(emptied.cps[0], false);
    return { linked: linked.cps[0], emptied: emptied.id, orphan: emptied.cps[0] };
}

describe('partner sweeps run', () => {
    it('a dry run reports the plan and writes nothing', async () => {
        await hiddenFixture();
        const report = await runner.run(f.ctx, { live: false, limits });
        expect(report).toMatchObject({ mode: 'dry-run', stopped: false, workTasksQueued: 0 });
        expect(report.links).toMatchObject({ total: 1, closed: 0 });
        expect(report.empty.deactivated).toBe(1);
        expect(await openLinks()).toBe(1);
        expect(await statuses()).toEqual(['active', 'active']);
        expect(await logRows()).toBe(0);
    });

    it('a live run closes the links (the stream hook retires the emptied partner), deactivates the rest, and a second run changes nothing', async () => {
        await hiddenFixture();
        const first = await runner.run(f.ctx, { live: true, limits });
        expect(first.stopped).toBe(false);
        expect(first.links.closed).toBe(1);
        expect(first.empty.deactivated).toBe(1);
        expect(await openLinks()).toBe(0);
        expect(await statuses()).toEqual(['inactive', 'inactive']);
        const reasons = await f.dataSource.query(
            `SELECT reason FROM partner_structure_log WHERE operation <> 'retire-empty'`,
        );
        expect(reasons.map((r: { reason: string }) => r.reason)).toContain(
            'counterparty-inactive-sweep (partner-sweeps script)',
        );
        const logged = await logRows();
        const second = await runner.run(f.ctx, { live: true, limits });
        expect(second).toMatchObject({ stopped: false, links: { closed: 0, total: 0 } });
        expect(second.empty.deactivated).toBe(0);
        expect(await logRows()).toBe(logged);
    });

    it('--only=links leaves the empty partners alone', async () => {
        await hiddenFixture();
        const report = await runner.run(f.ctx, { live: true, only: 'links', limits });
        expect(report.links.closed).toBe(1);
        expect(report.empty.total).toBe(0);
        expect(await statuses()).toEqual(['inactive', 'active']);
    });

    it.each([
        [
            'an active counterparty left behind',
            async (f2: { orphan: number }) => setActive(f2.orphan, true),
            'active-counterparty',
        ],
        [
            'an open order',
            async (f2: { orphan: number }) =>
                f.dataSource.query(
                    `INSERT INTO "order" ("customFieldsCounterpartyid", "orderPlacedAt", state) VALUES ($1, now(), 'PaymentSettled')`,
                    [String(f2.orphan)],
                ),
            'open-order',
        ],
        [
            'an unpaid proforma invoice',
            async (f2: { orphan: number }) =>
                f.dataSource.query(
                    `INSERT INTO proforma_invoice ("counterpartyId", status) VALUES ($1, 'issued')`,
                    [f2.orphan],
                ),
            'unpaid-proforma',
        ],
    ])('holds an empty partner with %s and sweeps the rest', async (_name, attach, reason) => {
        const fx = await hiddenFixture();
        await attach(fx);
        const report = await runner.run(f.ctx, { live: true, limits });
        expect(report.stopped).toBe(false);
        expect(report.held).toMatchObject([
            { partnerId: fx.emptied, counterpartyIds: [fx.orphan], reasons: [reason] },
        ]);
        expect(report.links.closed).toBe(1);
        expect(await statuses()).toEqual(['inactive', 'active']);
        const again = await runner.run(f.ctx, { live: true, limits });
        expect(again.held).toEqual(report.held);
        expect(again.links.closed).toBe(0);
        expect(await statuses()).toEqual(['inactive', 'active']);
        expect(sweepExitCode(again)).toBe(3);
    });

    it('holds a partner that closing would empty, leaving its links and the clean ones', async () => {
        const fx = await hiddenFixture();
        await f.dataSource.query(
            `INSERT INTO "order" ("customFieldsCounterpartyid", "orderPlacedAt", state) VALUES ($1, now(), 'PaymentSettled')`,
            [String(fx.linked)],
        );
        const report = await runner.run(f.ctx, { live: true, limits });
        expect(report.stopped).toBe(false);
        expect(report.held.map(h => h.reasons)).toEqual([['open-order']]);
        expect(report.links.closed).toBe(0);
        expect(await openLinks()).toBe(1);
        expect(await statuses()).toEqual(['active', 'inactive']);
        expect(sweepExitCode(report)).toBe(3);
    });

    it('a dry run reports the held partners and writes nothing', async () => {
        const fx = await hiddenFixture();
        await setActive(fx.orphan, true);
        const report = await runner.run(f.ctx, { live: false, limits });
        expect(report.held).toHaveLength(1);
        expect(await statuses()).toEqual(['active', 'active']);
        expect(await logRows()).toBe(0);
    });

    it('stops past a ceiling before any write', async () => {
        await hiddenFixture();
        const report = await runner.run(f.ctx, { live: true, limits: { ...limits, maxLinks: 0 } });
        expect(report.stopped).toContain('--max-links');
        expect(await openLinks()).toBe(1);
        expect(await logRows()).toBe(0);
    });

    it('the guard names an active counterparty among the close list', async () => {
        const fx = await hiddenFixture();
        expect(await guard.activeAmong(f.ctx, [fx.linked])).toEqual([]);
        await setActive(fx.linked, true);
        expect(await guard.activeAmong(f.ctx, [fx.linked])).toEqual([fx.linked]);
    });
});
