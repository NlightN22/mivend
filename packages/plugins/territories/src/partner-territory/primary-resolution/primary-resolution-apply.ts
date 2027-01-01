import { RequestContext, TransactionalConnection } from '@vendure/core';
import { unlinkLockKey } from '@mivend/plugin-partners';
import { findBounded, lockAggregates } from 'shared';
import { In } from 'typeorm';

import { PartnerPrimaryTerritoryResolution } from '../../entities/partner-primary-territory-resolution.entity';
import { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import { channelLockKey, MEMBER_BATCH_LIMIT } from '../../member-limits';
import { countOpenPrimaries } from './primary-resolution-read';
import type { ReportRow } from './primary-resolution-rules';

export const APPLY_BATCH = 100;

export interface ApplyContext {
    runId: string;
    runDate: string;
    actorAdministratorId: string | null;
}

// One transaction: partner locks, then the channel locks, then the read and the writes; returns the partners
// whose memberships no longer match the report (left untouched).
export function applyBatch(
    connection: TransactionalConnection,
    ctx: RequestContext,
    rows: readonly ReportRow[],
    run: ApplyContext,
): Promise<{ applied: number; changed: number[] }> {
    return connection.withTransaction(ctx, async tx => {
        const partnerIds = rows.map(r => r.partnerId);
        await lockAggregates(connection, tx, partnerIds.map(unlinkLockKey));
        const members = connection.getRepository(tx, PartnerTerritoryMember);
        const current = await findBounded(
            members,
            { where: { partnerId: In(partnerIds), kind: 'primary' } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const open = current.filter(m => m.validTo === null);
        const channels = [...new Set(open.map(m => m.channelId))].sort((a, b) => a - b);
        await lockAggregates(connection, tx, channels.map(channelLockKey));
        // Locks are held now; the rows are read again so a writer that ran before them is seen.
        const locked = await findBounded(
            members,
            { where: { partnerId: In(partnerIds), kind: 'primary' } },
            MEMBER_BATCH_LIMIT * 20,
        );
        const changed: number[] = [];
        const closing: PartnerTerritoryMember[] = [];
        const resolutions: PartnerPrimaryTerritoryResolution[] = [];
        for (const row of rows) {
            const mine = locked.filter(m => m.partnerId === row.partnerId && m.validTo === null);
            const target = mine.find(m => Number(m.id) === row.closedMemberId);
            const same =
                mine.length === 2 &&
                target !== undefined &&
                [...mine.map(m => m.territoryId)].sort((a, b) => a - b).join() ===
                    row.territoryIds.join() &&
                mine.every(m => m.validFrom < run.runDate);
            if (!same) {
                changed.push(row.partnerId);
                continue;
            }
            target.validTo = run.runDate;
            closing.push(target);
            resolutions.push(
                new PartnerPrimaryTerritoryResolution({
                    runId: run.runId,
                    runDate: run.runDate,
                    actorAdministratorId: run.actorAdministratorId,
                    partnerId: row.partnerId,
                    keptTerritoryId: row.keptTerritoryId as number,
                    closedTerritoryId: row.closedTerritoryId as number,
                    closedMemberId: row.closedMemberId as number,
                    rule: row.rule as number,
                    degraded: row.degraded,
                    openPrimariesBefore: 2,
                    openPrimariesAfter: 1,
                }),
            );
        }
        await members.save(closing, { chunk: MEMBER_BATCH_LIMIT });
        await connection
            .getRepository(tx, PartnerPrimaryTerritoryResolution)
            .save(resolutions, { chunk: MEMBER_BATCH_LIMIT });
        return { applied: closing.length, changed };
    });
}

export const NEW_INDEX = 'IDX_partner_territory_member_open_partner';
export const OLD_INDEX = 'IDX_partner_territory_member_open';

// The count and the index are one transaction under a table lock that blocks writers, so no second open
// primary can appear between them; the old index goes only after the new one exists.
export function finishWithIndex(
    connection: TransactionalConnection,
    ctx: RequestContext,
): Promise<{ created: boolean; remaining: number }> {
    return connection.withTransaction(ctx, async tx => {
        const run = connection.getRepository(tx, PartnerTerritoryMember);
        await run.query(`LOCK TABLE "partner_territory_member" IN SHARE ROW EXCLUSIVE MODE`);
        const remaining = (await countOpenPrimaries(connection, tx)).partnersWithTwoOpenPrimaries;
        if (remaining > 0) return { created: false, remaining };
        await run.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS "${NEW_INDEX}" ON "partner_territory_member" ("partnerId") WHERE "validTo" IS NULL AND "kind" = 'primary'`,
        );
        await run.query(`DROP INDEX IF EXISTS "${OLD_INDEX}"`);
        return { created: true, remaining: 0 };
    });
}
