import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

const TEAM_CEILING = 5_000;

export interface ReportingTeam {
    administratorIds: string[];
    erpIds: string[];
}

// A person's administrator id and the ones of everybody below them, through the ERP reporting hierarchy.
@Injectable()
export class ReportingHierarchyService {
    constructor(private readonly connection: TransactionalConnection) {}

    // The head and all subordinates at any depth, whatever department or branch; cycle-safe, live and active rows only.
    // erpIds covers people who have no administrator yet (an ERP manager is often not linked to one).
    async team(ctx: RequestContext, administratorId: ID): Promise<ReportingTeam> {
        const rows = await ctxQueryBounded<{ erpId: string; administratorId: string | null }>(
            this.connection,
            ctx,
            `WITH RECURSIVE team("erpId") AS (
                SELECT a."customFieldsErpid"::text FROM "administrator" a
                WHERE a."id"::text = $1 AND a."deletedAt" IS NULL AND a."customFieldsErpid" IS NOT NULL
                UNION
                SELECT em."erpId"::text FROM team t
                JOIN "employee_manager" em ON t."erpId" = ANY(em."managerErpIds")
                WHERE em."isActive" = true AND em."isDeleted" = false)
             SELECT t."erpId" AS "erpId", a."id"::text AS "administratorId" FROM team t
             LEFT JOIN "administrator" a ON a."customFieldsErpid" = t."erpId" AND a."deletedAt" IS NULL`,
            [String(administratorId)],
            TEAM_CEILING,
        );
        const own = String(administratorId);
        const ids = new Set(
            rows.flatMap(row => (row.administratorId ? [row.administratorId] : [])),
        );
        ids.add(own);
        return { administratorIds: [...ids], erpIds: [...new Set(rows.map(row => row.erpId))] };
    }
}
