import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { PartnerRefusalError } from '../partner-errors';
import { isValidSyncInterval } from './partner-sync-settings-rules';
import { PartnerSyncSettingsService } from './partner-sync-settings.service';

const LOCK_KEY = 'partner-sync-settings';
const PATH_SEPARATOR = ' › ';

export interface PartnerSyncView {
    group: { erpId: string; name: string; path: string } | null;
    intervalMinutes: number;
    enabled: boolean;
    lastRun: { at: Date; written: number; flagged: number } | null;
}

// The settings page: the only writer of the two internal global-settings fields.
@Injectable()
export class PartnerSyncAdminService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settings: PartnerSyncSettingsService,
    ) {}

    async view(ctx: RequestContext): Promise<PartnerSyncView> {
        const { groupErpId, intervalMinutes } = await this.settings.read(ctx);
        return {
            group: groupErpId === null ? null : await this.group(ctx, groupErpId),
            intervalMinutes,
            enabled: groupErpId !== null,
            lastRun: await this.lastRun(ctx),
        };
    }

    // A null group turns the sync off; a null interval keeps the stored one. One statement writes both columns.
    async set(
        ctx: RequestContext,
        groupErpId: string | null,
        intervalMinutes: number | null,
    ): Promise<PartnerSyncView> {
        if (intervalMinutes !== null && !isValidSyncInterval(intervalMinutes))
            throw new PartnerRefusalError('syncIntervalInvalid');
        await withAggregateLock(this.connection, ctx, LOCK_KEY, async tx => {
            if (groupErpId !== null && !(await this.exists(tx, groupErpId)))
                throw new PartnerRefusalError('syncGroupUnknown');
            await ctxQuery(
                this.connection,
                tx,
                `UPDATE global_settings
                 SET "customFieldsPartnersyncgrouperpid" = $1,
                     "customFieldsPartnersyncintervalminutes" =
                         COALESCE($2::int, "customFieldsPartnersyncintervalminutes")`,
                [groupErpId, intervalMinutes],
            );
        });
        return this.view(ctx);
    }

    private async exists(ctx: RequestContext, erpId: string): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM counterparty_group_erp WHERE "erpId" = $1 AND "isDeleted" = false`,
            [erpId],
        );
        return rows.length > 0;
    }

    private async group(
        ctx: RequestContext,
        erpId: string,
    ): Promise<{ erpId: string; name: string; path: string }> {
        const [row] = await ctxQuery<Array<{ name: string | null; path: string }>>(
            this.connection,
            ctx,
            `WITH RECURSIVE up("cur", "path", "depth") AS (
                SELECT g."parentId", ''::text, 0 FROM counterparty_group_erp g WHERE g."erpId" = $1
                UNION ALL
                SELECT p."parentId",
                       COALESCE(p."name", p."erpId") ||
                           CASE WHEN up."path" = '' THEN '' ELSE $2 || up."path" END,
                       up."depth" + 1
                  FROM up JOIN counterparty_group_erp p ON p."erpId" = up."cur" WHERE up."depth" < 20)
             SELECT g."name", COALESCE((SELECT "path" FROM up ORDER BY "depth" DESC LIMIT 1), '') AS "path"
               FROM counterparty_group_erp g WHERE g."erpId" = $1`,
            [erpId, PATH_SEPARATOR],
        );
        return { erpId, name: row?.name || erpId, path: row?.path ?? '' };
    }

    private async lastRun(ctx: RequestContext): Promise<PartnerSyncView['lastRun']> {
        const [row] = await ctxQuery<Array<{ at: Date; written: number; flagged: number }>>(
            this.connection,
            ctx,
            `SELECT g."createdAt" AS "at", cardinality(g."counterpartyIds") AS "written",
                    (SELECT count(*)::int FROM partner p
                      WHERE p.id = ANY(g."partnerIds") AND p."reviewReason" = 'sync-conflict') AS "flagged"
               FROM partner_structure_log g
              WHERE g.operation = 'populate-sync' AND g.reason = 'sync-run'
              ORDER BY g.id DESC LIMIT 1`,
        );
        return row ?? null;
    }
}
