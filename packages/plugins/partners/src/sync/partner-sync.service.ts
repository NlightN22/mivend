import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, groupSubtreeSql } from 'shared';

import { PartnerStructureLogService } from '../partner-structure-log.service';
import { ENSURE_BATCH_MAX, PartnerEnsureService } from './partner-ensure.service';
import { PartnerSyncSettingsService } from './partner-sync-settings.service';

export const SYNC_RUN_REASON = 'sync-run';
export const SCAN_MAX = 5000;
export const WRITE_MAX = 500;

const TAX = `regexp_replace(coalesce(c.inn, ''), '\\D', '', 'g')`;

export interface SyncRunResult {
    ran: boolean;
    scanned: number;
    created: number;
    joined: number;
    flagged: number;
    skippedNoManager: number;
    failed: number;
    changed: number;
}

const empty = (ran: boolean): SyncRunResult => ({
    ran,
    scanned: 0,
    created: 0,
    joined: 0,
    flagged: 0,
    skippedNoManager: 0,
    failed: 0,
    changed: 0,
});

// Finds group counterparties with a valid tax id and no partner, in id order, and ensures each one.
// A run that wrote or newly flagged something leaves one audit row; running twice changes nothing the second time.
@Injectable()
export class PartnerSyncService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settings: PartnerSyncSettingsService,
        private readonly ensure: PartnerEnsureService,
        private readonly log: PartnerStructureLogService,
    ) {}

    async run(
        ctx: RequestContext,
        limits = { scan: SCAN_MAX, write: WRITE_MAX },
    ): Promise<SyncRunResult> {
        const { groupErpId, intervalMinutes } = await this.settings.read(ctx);
        if (groupErpId === null) return empty(false);
        if (await this.ranWithin(ctx, intervalMinutes)) return empty(false);
        const result = empty(true);
        const partnerIds = new Set<number>();
        const counterpartyIds: number[] = [];
        let cursor = 0;
        while (result.scanned < limits.scan && result.created + result.joined < limits.write) {
            const size = Math.min(
                ENSURE_BATCH_MAX,
                limits.scan - result.scanned,
                limits.write - result.created - result.joined,
            );
            const page = await this.candidates(ctx, groupErpId, cursor, size);
            if (page.length === 0) break;
            cursor = page[page.length - 1];
            result.scanned += page.length;
            for (const { counterpartyId, outcome } of await this.ensure.ensureBatch(ctx, page, {
                asSystem: true,
            })) {
                if (outcome.status === 'created' || outcome.status === 'joined') {
                    result[outcome.status] += 1;
                    result.changed += 1;
                    partnerIds.add(outcome.partnerId);
                    counterpartyIds.push(counterpartyId);
                } else if (outcome.status === 'review') {
                    result.flagged += 1;
                    if (outcome.newlyFlagged) result.changed += 1;
                    outcome.partnerIds.forEach(id => partnerIds.add(id));
                } else if (outcome.status === 'not-eligible' && outcome.reason === 'no-manager')
                    result.skippedNoManager += 1;
                else if (outcome.status === 'failed') result.failed += 1;
            }
        }
        if (result.changed > 0)
            await this.log.record(ctx, {
                operation: 'populate-sync',
                reason: SYNC_RUN_REASON,
                partnerIds: [...partnerIds].sort((a, b) => a - b),
                counterpartyIds,
            });
        return result;
    }

    private async ranWithin(ctx: RequestContext, minutes: number): Promise<boolean> {
        const [row] = await ctxQuery<Array<{ recent: boolean }>>(
            this.connection,
            ctx,
            `SELECT EXISTS (SELECT 1 FROM partner_structure_log
                            WHERE operation = 'populate-sync' AND reason = $1
                              AND "createdAt" > now() - make_interval(mins => $2)) AS recent`,
            [SYNC_RUN_REASON, minutes],
        );
        return row.recent;
    }

    private candidates(
        ctx: RequestContext,
        groupErpId: string,
        afterId: number,
        size: number,
    ): Promise<number[]> {
        return ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT c.id FROM counterparty c
             WHERE c.id > $1
               AND c."isActive"
               AND c."erpGroupLabel" IN ${groupSubtreeSql('$2::text[]')}
               AND length(${TAX}) IN (10, 12) AND ${TAX} !~ '^(\\d)\\1*$'
               AND c.id NOT IN (
                   SELECT unnest(g."counterpartyIds") FROM partner_structure_log g
                   WHERE g.operation = 'populate-sync'
                     AND ((g.reason = 'sync-conflict' AND EXISTS (
                              SELECT 1 FROM partner p WHERE p.id = ANY(g."partnerIds")
                                AND p."reviewReason" = 'sync-conflict'))
                          OR (g.reason = 'sync-too-large' AND g."createdAt" > now() - interval '1 day')
                          OR (g.reason = 'sync-no-manager' AND g."createdAt" > now() - interval '1 day')))
               AND NOT EXISTS (SELECT 1 FROM partner_counterparty l
                               WHERE l."counterpartyId" = c.id AND l."validTo" IS NULL)
             ORDER BY c.id LIMIT $3`,
            [afterId, [groupErpId], size],
        ).then(rows => rows.map(r => r.id));
    }
}
