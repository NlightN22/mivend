import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

const TEAM_CEILING = 5_000;

// A person's administrator id and the ones of everybody below them, through the ERP reporting hierarchy.
@Injectable()
export class ReportingHierarchyService {
    constructor(private readonly connection: TransactionalConnection) {}

    // The head and all subordinates at any depth, whatever department or branch; cycle-safe, live and active rows only.
    async teamAdministratorIds(ctx: RequestContext, administratorId: ID): Promise<string[]> {
        const rows = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            `WITH RECURSIVE team("erpId") AS (
                SELECT a."customFieldsErpid" FROM "administrator" a
                WHERE a."id"::text = $1 AND a."deletedAt" IS NULL AND a."customFieldsErpid" IS NOT NULL
                UNION
                SELECT em."erpId" FROM team t
                JOIN "employee_manager" em ON t."erpId" = ANY(em."managerErpIds")
                WHERE em."isActive" = true AND em."isDeleted" = false)
             SELECT DISTINCT a."id"::text AS "id" FROM "administrator" a
             WHERE a."deletedAt" IS NULL AND a."customFieldsErpid" IN (SELECT "erpId" FROM team)`,
            [String(administratorId)],
            TEAM_CEILING,
        );
        const own = String(administratorId);
        return rows.some(row => row.id === own)
            ? rows.map(row => row.id)
            : [own, ...rows.map(row => row.id)];
    }
}
