import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { inactiveSql, nearestHeadSql, TOP_ERP_ID_SQL } from '@mivend/plugin-access-control';
import { VERIFIED_SIGNED_COPY_SQL } from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

import { SIGNED_COPY_NOTICE_DAYS } from './signed-copy-notice-body';

const MAX_RECIPIENTS = 5_000;
const MAX_DATES = 20;
const CHECK_CODE = 'contract.signed-copy-required';

// The manager of the counterparty; one who is switched off or absent passes to the nearest head, else the top.
const MANAGER_SQL = `COALESCE(a."customFieldsErpid", p."managerErpId")`;
const RECIPIENT_SQL = `CASE WHEN ${MANAGER_SQL} IS NOT NULL AND NOT ${inactiveSql(MANAGER_SQL)}
        THEN ${MANAGER_SQL} ELSE COALESCE(${nearestHeadSql(MANAGER_SQL)}, ${TOP_ERP_ID_SQL}) END`;

export interface RecipientCount {
    ownerErpId: string;
    contracts: number;
}

// System reads without visibility scope: the reminder goes to the counterparty's own manager or head.
@Injectable()
export class SignedCopyNoticeFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Block dates of enabled signed-copy rows whose reminder window is open on `today`.
    async openWindows(ctx: RequestContext, today: string): Promise<string[]> {
        const rows = await ctxQueryBounded<{ blockFrom: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT to_char("blockFrom", 'YYYY-MM-DD') AS "blockFrom" FROM check_policy
              WHERE "checkCode" = $1 AND enabled AND "blockFrom" IS NOT NULL
                AND $2::date >= "blockFrom" - $3::int AND $2::date < "blockFrom"
              ORDER BY 1`,
            [CHECK_CODE, today, SIGNED_COPY_NOTICE_DAYS],
            MAX_DATES,
        );
        return rows.map(row => row.blockFrom);
    }

    // Active customer contracts with no confirmed signed scan, counted per recipient in one bounded query.
    countPerRecipient(ctx: RequestContext): Promise<RecipientCount[]> {
        return ctxQueryBounded<RecipientCount>(
            this.connection,
            ctx,
            `SELECT r AS "ownerErpId", count(*)::int AS contracts FROM (
                SELECT ${RECIPIENT_SQL} AS r
                  FROM contract c
                  JOIN counterparty p ON p.id::text = c."counterpartyId"
                  LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL
                 WHERE c."isActive" AND c."finishedOn" IS NULL AND c."isCustomerContract" IS TRUE AND p."isActive"
                   AND NOT ${VERIFIED_SIGNED_COPY_SQL('c.id')}) t
              WHERE r IS NOT NULL GROUP BY r ORDER BY r`,
            [],
            MAX_RECIPIENTS,
        );
    }

    // Every open task, so a reminder whose window or count is gone can be closed.
    openPairs(ctx: RequestContext): Promise<Array<{ ownerErpId: string; blockFrom: string }>> {
        return ctxQueryBounded(
            this.connection,
            ctx,
            `SELECT "ownerErpId", to_char("blockFrom", 'YYYY-MM-DD') AS "blockFrom"
               FROM external_signed_copy_notice_task WHERE status = 'open'`,
            [],
            MAX_RECIPIENTS,
        );
    }
}
