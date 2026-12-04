import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ctxQueryBounded } from 'shared';

const ASSIGNEE_RIGHT = CustomPermission.BeTerritoryAssignee.Permission;
const CANDIDATE_CEILING = 5_000;

export interface AssigneeCandidate {
    id: string;
    name: string;
}

// undefined = no such administrator; null = the administrator has no department.
@Injectable()
export class AdministratorDirectory {
    constructor(private readonly connection: TransactionalConnection) {}

    async departmentOf(
        ctx: RequestContext,
        administratorId: string,
    ): Promise<string | null | undefined> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        if (!person) return undefined;
        return (person.customFields as { departmentId?: string | null }).departmentId ?? null;
    }

    async erpIdOf(ctx: RequestContext, administratorId: string): Promise<string | null> {
        const person = await this.connection
            .getRepository(ctx, Administrator)
            .findOneBy({ id: administratorId });
        return (person?.customFields as { erpId?: string | null } | undefined)?.erpId ?? null;
    }

    // Display names of persons a visible record refers to; a deleted administrator keeps the name in history.
    async names(ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
        const wanted = [...new Set(ids)];
        if (wanted.length === 0) return new Map();
        const rows = await ctxQueryBounded<AssigneeCandidate>(
            this.connection,
            ctx,
            `SELECT a."id"::text AS "id", trim(concat(a."firstName", ' ', a."lastName")) AS "name"
             FROM "administrator" a WHERE a."id"::text = ANY($1::text[])`,
            [wanted],
            wanted.length,
        );
        return new Map(rows.map(row => [row.id, row.name]));
    }

    // Live administrators of the given team (null = everybody).
    people(ctx: RequestContext, administratorIds: string[] | null): Promise<AssigneeCandidate[]> {
        return ctxQueryBounded<AssigneeCandidate>(
            this.connection,
            ctx,
            `SELECT a."id"::text AS "id", trim(concat(a."firstName", ' ', a."lastName")) AS "name"
             FROM "administrator" a
             WHERE a."deletedAt" IS NULL AND ($1::text[] IS NULL OR a."id"::text = ANY($1::text[]))
             ORDER BY "name", a."id"`,
            [administratorIds],
            CANDIDATE_CEILING,
        );
    }

    // Administrators of the given team (null = everybody) whose role holds the assignee right.
    candidates(
        ctx: RequestContext,
        administratorIds: string[] | null,
        onlyId?: string,
    ): Promise<AssigneeCandidate[]> {
        return ctxQueryBounded<AssigneeCandidate>(
            this.connection,
            ctx,
            `SELECT DISTINCT a."id"::text AS "id",
                    trim(concat(a."firstName", ' ', a."lastName")) AS "name"
             FROM "administrator" a
             JOIN "user_roles_role" ur ON ur."userId" = a."userId"
             JOIN "role" r ON r."id" = ur."roleId"
             WHERE a."deletedAt" IS NULL
               AND ($1::text[] IS NULL OR a."id"::text = ANY($1::text[]))
               AND $2 = ANY(string_to_array(r."permissions", ','))
               AND ($3::text IS NULL OR a."id"::text = $3)
             ORDER BY "name"`,
            [administratorIds, ASSIGNEE_RIGHT, onlyId ?? null],
            CANDIDATE_CEILING,
        );
    }
}
