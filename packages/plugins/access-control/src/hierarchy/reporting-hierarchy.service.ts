import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { ACCOUNT_HEADS_SQL, TEAM_SQL } from './hierarchy-sql';
import { effectiveEdges, ReportingGraph, type ReportingRow } from './reporting-graph';

export const TEAM_CEILING = 5_000;
// The graph reads inactive rows too, to walk through them.
const ROW_CEILING = 20_000;

export interface ReportingTeam {
    administratorIds: string[];
    erpIds: string[];
}

// The only reader of the reporting rows; a module decides what its action does with the answer.
@Injectable()
export class ReportingHierarchyService {
    // Per-request memo: every scope loader of one request asks for the same team. A failed load is dropped.
    private teams = new WeakMap<RequestContext, Map<string, Promise<ReportingTeam>>>();

    constructor(private readonly connection: TransactionalConnection) {}

    // The head and all subordinates at any depth, whatever department or branch; inactive links are skipped.
    // erpIds covers people who have no administrator yet (an ERP manager is often not linked to one).
    team(ctx: RequestContext, administratorId: ID): Promise<ReportingTeam> {
        const key = String(administratorId);
        const byAdmin = this.teams.get(ctx) ?? new Map<string, Promise<ReportingTeam>>();
        this.teams.set(ctx, byAdmin);
        const known = byAdmin.get(key);
        if (known) return known;
        const loaded = this.loadTeam(ctx, administratorId);
        byAdmin.set(key, loaded);
        loaded.catch(() => byAdmin.delete(key));
        return loaded;
    }

    private async loadTeam(ctx: RequestContext, administratorId: ID): Promise<ReportingTeam> {
        const rows = await ctxQueryBounded<{ erpId: string; administratorId: string | null }>(
            this.connection,
            ctx,
            TEAM_SQL,
            [String(administratorId)],
            TEAM_CEILING,
        );
        const ids = new Set(
            rows.flatMap(row => (row.administratorId ? [row.administratorId] : [])),
        );
        ids.add(String(administratorId));
        return { administratorIds: [...ids], erpIds: [...new Set(rows.map(row => row.erpId))] };
    }

    // The nearest active heads who have an administrator; the others are passed over to the next one up.
    async heads(ctx: RequestContext, erpId: string): Promise<string[]> {
        const rows = await ctxQueryBounded<{ administratorId: string }>(
            this.connection,
            ctx,
            ACCOUNT_HEADS_SQL,
            [erpId],
            TEAM_CEILING,
        );
        return rows.map(row => row.administratorId);
    }

    // The graph of active people; `within` keeps a scoped caller from seeing beyond the own team.
    async graph(ctx: RequestContext, within: readonly string[] | null): Promise<ReportingGraph> {
        const rows = await ctxQueryBounded<ReportingRow>(
            this.connection,
            ctx,
            `SELECT "erpId", "managerErpIds"::text[] AS "managerErpIds",
                    ("isActive" AND NOT "isDeleted") AS "active" FROM "employee_manager"`,
            [],
            ROW_CEILING,
        );
        const edges = effectiveEdges(rows);
        if (within === null) return new ReportingGraph(edges);
        const team = new Set(within);
        return new ReportingGraph(
            edges
                .filter(e => team.has(e.erpId))
                .map(e => ({ erpId: e.erpId, headErpIds: e.headErpIds.filter(h => team.has(h)) })),
        );
    }

    // The ERP departments of the given active people.
    async departmentsOf(ctx: RequestContext, erpIds: readonly string[]): Promise<string[]> {
        if (erpIds.length === 0) return [];
        const rows = await ctxQueryBounded<{ departmentErpId: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "departmentErpId" FROM "employee_manager"
             WHERE "erpId" = ANY($1::text[]) AND "isActive" = true AND "isDeleted" = false
                AND "departmentErpId" IS NOT NULL`,
            [[...erpIds]],
            TEAM_CEILING,
        );
        return rows.map(row => row.departmentErpId);
    }
}
