import { Injectable } from '@nestjs/common';
import { PaginatedList } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, ctxQueryBounded } from 'shared';

import { inactiveSql, nearestHeadSql } from './hierarchy-sql';

export interface ReportingGapHead {
    erpId: string;
    name: string | null;
}

export interface ReportingGap {
    erpId: string;
    name: string | null;
    isDeleted: boolean;
    absenceReason: string | null;
    // Active people who point straight at the switched-off link.
    subordinateCount: number;
    // Null: nobody active stands above, the people below have no head.
    nextHead: ReportingGapHead | null;
}

export interface ReportingGapListOptions {
    skip?: number | null;
    take?: number | null;
    search?: string | null;
}

const nameSql = (erpId: string): string => `COALESCE(
    (SELECT NULLIF(btrim(concat_ws(' ', a."firstName", a."lastName")), '') FROM "administrator" a
        WHERE a."customFieldsErpid" = ${erpId} AND a."deletedAt" IS NULL LIMIT 1),
    (SELECT eu."fullName" FROM "erp_user" eu WHERE eu."erpId" = ${erpId} LIMIT 1))`;

const GAPS = `SELECT g."erpId", g."isDeleted", g."absenceReason", ${nameSql('g."erpId"')} AS "name",
        s."n" AS "subordinateCount"
    FROM "employee_manager" g
    JOIN LATERAL (SELECT COUNT(*)::int AS "n" FROM "employee_manager" c
        WHERE g."erpId" = ANY(c."managerErpIds") AND NOT ${inactiveSql('c."erpId"')}) s ON s."n" > 0
    WHERE (g."isActive" = false OR g."isDeleted" = true)`;

// The inactive links of the reporting chain that still have active people below, for data quality.
@Injectable()
export class ReportingGapsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: ReportingGapListOptions,
    ): Promise<PaginatedList<ReportingGap>> {
        const search = options.search?.trim() ?? '';
        const filtered = `FROM (${GAPS}) q WHERE $1 = ''
            OR strpos(lower(concat_ws(' ', q."name", q."erpId")), lower($1)) > 0`;
        const take = clampTake(options.take ?? undefined);
        const [count] = await ctxQueryBounded<{ total: number }>(
            this.connection,
            ctx,
            `SELECT COUNT(*)::int AS "total" ${filtered}`,
            [search],
            1,
        );
        const rows = await ctxQueryBounded<
            Omit<ReportingGap, 'nextHead'> & { headErpId: string | null; headName: string | null }
        >(
            this.connection,
            ctx,
            `SELECT p.*, ${nameSql('p."headErpId"')} AS "headName" FROM (
                SELECT q.*, ${nearestHeadSql('q."erpId"')} AS "headErpId" ${filtered}
                ORDER BY q."subordinateCount" DESC, q."erpId" LIMIT $2 OFFSET $3) p
             ORDER BY p."subordinateCount" DESC, p."erpId"`,
            [search, take, clampSkip(options.skip ?? undefined)],
            take,
        );
        return {
            totalItems: Number(count.total),
            items: rows.map(({ headErpId, headName, ...row }) => ({
                ...row,
                nextHead: headErpId ? { erpId: headErpId, name: headName } : null,
            })),
        };
    }
}
