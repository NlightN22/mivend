import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Counterparty } from '@mivend/plugin-counterparty';
import type { SalesClientTotalsService, CounterpartyNetSales } from '@mivend/plugin-analytics';
import { createTestConnection, dropTestSchema } from 'shared';

import { todayIso } from '../../date-rules';
import { EffectiveDateService } from '../../effective-date.service';
import { PartnerPrimaryTerritoryResolution } from '../../entities/partner-primary-territory-resolution.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { PartnerPrimaryTerritoryResolutionService } from '../../partner-territory/primary-resolution/primary-resolution.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the locks, the closing of the loser interval, the journal and the swap of the unique index.
let f: Fixture;
let service: PartnerPrimaryTerritoryResolutionService;
let sales: { rows: CounterpartyNetSales[] | null; calls: number };
let tb: number;
let tc: number;
const DAY = todayIso();

beforeAll(async () => {
    f = await createFixture('territories_primary_resolution', { journal: true });
    const connection = createTestConnection(f.dataSource, { lockScope: f.schema });
    sales = { rows: [], calls: 0 };
    const stub = {
        netByCounterparty: async () => {
            sales.calls += 1;
            return sales.rows;
        },
    } as unknown as SalesClientTotalsService;
    service = new PartnerPrimaryTerritoryResolutionService(
        connection,
        new EffectiveDateService(),
        stub,
    );
});

beforeEach(async () => {
    await f.reset();
    await f.dataSource.query(`DROP INDEX IF EXISTS "IDX_partner_territory_member_open_partner"`);
    await f.dataSource.query(
        `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_territory_member_open" ON "partner_territory_member" ("partnerId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
    );
    await f.dataSource.query(`TRUNCATE "change_journal_entry"`);
    sales.rows = [];
    sales.calls = 0;
    tb = Number((await f.territory('b2b territory', 'dept-1', 'b2b')).id);
    tc = Number((await f.territory('b2c territory', 'dept-1', 'b2c')).id);
    await assign(tb, 'A');
    await assign(tc, 'B');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const assign = (territoryId: number, administratorId: string): Promise<TerritoryAssignee> =>
    f.dataSource
        .getRepository(TerritoryAssignee)
        .save(new TerritoryAssignee({ territoryId, administratorId, validFrom: '2020-01-01' }));

function explain(reason: unknown): string {
    const e = reason as { driverError?: { detail?: string; where?: string } } | undefined;
    return `${String(reason)} | detail: ${e?.driverError?.detail ?? '-'} | where: ${e?.driverError?.where ?? '-'}`;
}

async function dual(owner: string | null, validFrom = '2020-01-01'): Promise<number> {
    const partner = Number((await f.partners.partner(`p${Math.random()}`, owner)).id);
    const repo = f.dataSource.getRepository(PartnerTerritoryMember);
    for (const [territoryId, channel] of [
        [tb, 'b2b'],
        [tc, 'b2c'],
    ] as const) {
        const channelId = Number((await f.channel(channel)).id);
        await repo.save(
            new PartnerTerritoryMember({
                partnerId: partner,
                territoryId,
                channelId,
                kind: 'primary',
                validFrom,
            }),
        );
    }
    return partner;
}

async function withCounterparty(
    partner: number,
    fields: Partial<Pick<Counterparty, 'assignedManagerId' | 'erpGroupLabel'>>,
): Promise<Counterparty> {
    const cp = await f.counterparty(true);
    await f.dataSource.getRepository(Counterparty).update({ id: cp.id }, fields);
    await f.partners.link(partner, Number(cp.id));
    return cp;
}

const openOf = (partnerId: number): Promise<PartnerTerritoryMember[]> =>
    f.dataSource
        .getRepository(PartnerTerritoryMember)
        .find({ where: { partnerId } })
        .then(rows => rows.filter(r => r.validTo === null));

const indexes = async (): Promise<string[]> =>
    (
        (await f.dataSource.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'partner_territory_member'`,
        )) as Array<{ indexname: string }>
    ).map(r => r.indexname);

const confirmed = async (allowDegraded = false): ReturnType<typeof service.run> => {
    const dry = await service.run(f.ctx, { dryRun: true });
    return service.run(f.ctx, {
        dryRun: false,
        confirmationToken: dry.confirmationToken,
        allowDegraded,
        actorAdministratorId: '7',
    });
};

describe('dual-segment primary territory resolution', () => {
    it('decides each of the four rules, closes the loser with the run date and ends with the unique index', async () => {
        const one = await dual('B');
        const two = await dual(null);
        const cpTwo = await withCounterparty(two, { assignedManagerId: 'A' });
        sales.rows = [{ counterpartyErpId: cpTwo.erpId, currency: 'RUB', amount: '100.00' }];
        const three = await dual(null);
        await withCounterparty(three, { erpGroupLabel: 'B2B Town' });
        const four = await dual(null);

        const result = await confirmed();

        expect(result.totalsByRule.map(t => t.partners)).toEqual([1, 1, 1, 1]);
        expect(result.before).toEqual({ partnersWithTwoOpenPrimaries: 4, openPrimaryRows: 8 });
        expect(result.after).toEqual({ partnersWithTwoOpenPrimaries: 0, openPrimaryRows: 4 });
        const kept = async (p: number): Promise<number> => (await openOf(p))[0].territoryId;
        expect([await kept(one), await kept(two), await kept(three), await kept(four)]).toEqual([
            tc,
            tb,
            tb,
            tc,
        ]);
        const closed = await f.dataSource
            .getRepository(PartnerTerritoryMember)
            .findOneByOrFail({ partnerId: one, territoryId: tb });
        expect(closed.validTo).toBe(DAY);
        expect(closed.validFrom).toBe('2020-01-01');
        const rows = await f.dataSource.getRepository(PartnerPrimaryTerritoryResolution).find();
        expect(rows).toHaveLength(4);
        expect(rows.every(r => r.runId === result.runId && r.actorAdministratorId === '7')).toBe(
            true,
        );
        const journal = await f.dataSource.query(
            `SELECT "entityId", "changes" FROM "change_journal_entry" WHERE "entityType" = 'PartnerTerritoryMember' AND "action" = 'update'`,
        );
        expect(journal).toHaveLength(4);
        const closedIds = (await f.dataSource.getRepository(PartnerTerritoryMember).find()).filter(
            m => m.validTo === DAY,
        );
        expect(journal.map((j: { entityId: string }) => j.entityId).sort()).toEqual(
            closedIds.map(m => String(m.id)).sort(),
        );
        expect(JSON.stringify(journal[0].changes)).toContain(DAY);
        expect(result.indexCreated).toBe(true);
        const names = await indexes();
        expect(names).toContain('IDX_partner_territory_member_open_partner');
        expect(names).not.toContain('IDX_partner_territory_member_open');
        await expect(
            f.dataSource.getRepository(PartnerTerritoryMember).save(
                new PartnerTerritoryMember({
                    partnerId: one,
                    territoryId: tb,
                    channelId: Number((await f.channel('b2b')).id),
                    kind: 'primary',
                    validFrom: DAY,
                }),
            ),
        ).rejects.toThrow();
    });

    it('a dry run writes nothing and reports what the real run then does', async () => {
        await dual('B');
        await dual('A');
        await dual(null);
        const before = await f.dataSource.getRepository(PartnerTerritoryMember).find();
        const journalBefore = await f.dataSource.query(
            `SELECT count(*)::int AS n FROM "change_journal_entry"`,
        );
        const dry = await service.run(f.ctx, { dryRun: true });
        expect(await f.dataSource.getRepository(PartnerTerritoryMember).find()).toEqual(before);
        expect(await f.dataSource.getRepository(PartnerPrimaryTerritoryResolution).count()).toBe(0);
        const journal = await f.dataSource.query(
            `SELECT count(*)::int AS n FROM "change_journal_entry"`,
        );
        expect(journal[0].n).toBe(journalBefore[0].n);
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open_partner');
        const real = await service.run(f.ctx, {
            dryRun: false,
            confirmationToken: dry.confirmationToken,
        });
        expect(real.totalsByRule).toEqual(dry.totalsByRule);
        expect(real.applied).toBe(dry.resolved);
    });

    it('refuses a real run without the token of the current report', async () => {
        const partner = await dual('A');
        await expect(service.run(f.ctx, { dryRun: false })).rejects.toThrow(/dry run/);
        const dry = await service.run(f.ctx, { dryRun: true });
        await f.dataSource.query(
            `UPDATE "territory_assignee" SET "administratorId" = CASE "administratorId" WHEN 'A' THEN 'B' ELSE 'A' END`,
        );
        await expect(
            service.run(f.ctx, { dryRun: false, confirmationToken: dry.confirmationToken }),
        ).rejects.toThrow(/dry run/);
        expect(await openOf(partner)).toHaveLength(2);
    });

    it('does not read the turnover when rule 1 decides', async () => {
        await dual('B');
        await confirmed();
        expect(sales.calls).toBe(0);
    });

    it('a failing analytics read marks the partner degraded and the real run needs allowDegraded', async () => {
        const partner = await dual(null);
        await withCounterparty(partner, { assignedManagerId: 'A' });
        sales.rows = null;
        const dry = await service.run(f.ctx, { dryRun: true });
        expect(dry.degraded).toBe(1);
        await expect(
            service.run(f.ctx, { dryRun: false, confirmationToken: dry.confirmationToken }),
        ).rejects.toThrow(/turnover/);
        expect(await openOf(partner)).toHaveLength(2);
        const real = await service.run(f.ctx, {
            dryRun: false,
            confirmationToken: dry.confirmationToken,
            allowDegraded: true,
        });
        expect(real.applied).toBe(1);
        expect(await openOf(partner)).toHaveLength(1);
    });

    it('a second run changes nothing', async () => {
        await dual('B');
        const first = await confirmed();
        const rows = await f.dataSource.getRepository(PartnerPrimaryTerritoryResolution).count();
        const second = await confirmed();
        expect(second.applied).toBe(0);
        expect(second.resolved).toBe(0);
        expect(second.indexCreated).toBe(true);
        expect(first.applied).toBe(1);
        expect(await f.dataSource.getRepository(PartnerPrimaryTerritoryResolution).count()).toBe(
            rows,
        );
    });

    it('leaves a partner with a future-dated or same-day membership untouched and creates no index', async () => {
        const future = await dual('B', DAY);
        const fine = await dual('B');
        const result = await confirmed();
        expect(result.refused).toBe(1);
        expect(result.rows.find(r => r.partnerId === future)?.status).toBe('FUTURE_DATED');
        expect(await openOf(future)).toHaveLength(2);
        expect(await openOf(fine)).toHaveLength(1);
        expect(result.indexCreated).toBe(false);
        expect(result.after.partnersWithTwoOpenPrimaries).toBe(1);
        expect(await indexes()).not.toContain('IDX_partner_territory_member_open_partner');
    });

    it('racing a close of the same partner never leaves two open primaries or deadlocks', async () => {
        for (let round = 0; round < 4; round += 1) {
            const partner = await dual('B');
            const dry = await service.run(f.ctx, { dryRun: true });
            const results = await Promise.allSettled([
                service.run(f.ctx, { dryRun: false, confirmationToken: dry.confirmationToken }),
                f.partners.members.close(f.ctx, round % 2 === 0 ? tb : tc, [partner]),
            ]);
            for (const r of results) {
                if (r.status === 'rejected') expect(explain(r.reason)).not.toMatch(/deadlock/i);
            }
            expect((await openOf(partner)).length).toBeLessThanOrEqual(1);
            await f.dataSource.query(
                `DROP INDEX IF EXISTS "IDX_partner_territory_member_open_partner"`,
            );
            await f.dataSource.query(
                `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_territory_member_open" ON "partner_territory_member" ("partnerId", "channelId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
            );
            await f.dataSource.query(
                `TRUNCATE "partner_territory_member", "partner_primary_territory_resolution"`,
            );
        }
    });
});
