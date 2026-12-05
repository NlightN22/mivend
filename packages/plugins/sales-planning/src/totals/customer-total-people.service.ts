import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, ctxQueryBounded, getRawManyBounded } from 'shared';

import { CustomerTotalScopeService, type TotalQueryBase } from './customer-total-scope.service';
import { customerTotalCtes, personRows } from './customer-total-sql';
import {
    levelTree,
    type LevelTree,
    type PersonTotals,
    type ReportingEdge,
} from './customer-total-tree';
import type { CustomerTotalLevelDto, CustomerTotalPeriod } from './customer-total.types';

// People with customers, and rows of the reporting hierarchy: more is a defect, never a partial sum.
const PEOPLE_CEILING = 5_000;

// The levels of the reporting hierarchy over the customer totals: one aggregate by person, rolled up in memory.
@Injectable()
export class CustomerTotalPeopleService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: CustomerTotalScopeService,
    ) {}

    async level(
        ctx: RequestContext,
        period: CustomerTotalPeriod,
        person: string | null,
        window: { skip?: number | null; take?: number | null },
    ): Promise<CustomerTotalLevelDto> {
        const base = await this.scopes.base(ctx, period);
        const tree = await this.tree(ctx, base, person);
        const at = person ?? base.root;
        const names = await this.names(ctx, [...tree.path, ...tree.children.map(c => c.erpId)]);
        const named = (erpId: string): { personErpId: string; name: string | null } => ({
            personErpId: erpId,
            name: names.get(erpId) ?? null,
        });
        const children = tree.children
            .map(child => ({ ...named(child.erpId), totals: child.totals }))
            .sort(
                (a, b) =>
                    (b.totals.total ?? -1) - (a.totals.total ?? -1) ||
                    a.personErpId.localeCompare(b.personErpId),
            );
        const skip = clampSkip(window.skip ?? undefined);
        return {
            path: tree.path.map(named),
            node: {
                personErpId: at,
                name: at ? (names.get(at) ?? null) : null,
                totals: tree.totals,
            },
            children: children.slice(skip, skip + clampTake(window.take ?? undefined)),
            childCount: children.length,
            directCustomers: tree.directCustomers,
        };
    }

    // The persons whose customers a list of one level reads; null = no restriction.
    async placedUnder(
        ctx: RequestContext,
        base: TotalQueryBase,
        person: string | null,
        directOnly: boolean,
    ): Promise<Array<string | null> | null> {
        if (!directOnly && (person === null || person === base.root)) return null;
        const tree = await this.tree(ctx, base, person);
        return directOnly ? tree.direct : [...tree.members];
    }

    private async tree(
        ctx: RequestContext,
        base: TotalQueryBase,
        person: string | null,
    ): Promise<LevelTree> {
        // A person outside the caller's team answers like a missing one.
        if (person !== null && base.team !== null && !base.team.includes(person)) {
            throw new EntityNotFoundError('Employee', person);
        }
        const persons = await this.persons(ctx, base);
        const edges = await ctxQueryBounded<ReportingEdge>(
            this.connection,
            ctx,
            `SELECT "erpId", "managerErpIds"::text[] AS "managerErpIds" FROM "employee_manager"
             WHERE "isActive" = true AND "isDeleted" = false`,
            [],
            PEOPLE_CEILING,
        );
        const team = base.team === null ? null : new Set(base.team);
        // A scoped caller never climbs or lists beyond the own team.
        const own = team
            ? edges
                  .filter(e => team.has(e.erpId))
                  .map(e => ({
                      erpId: e.erpId,
                      managerErpIds: e.managerErpIds.filter(id => team.has(id)),
                  }))
            : edges;
        return levelTree(persons, own, base.root, person);
    }

    private persons(ctx: RequestContext, base: TotalQueryBase): Promise<PersonTotals[]> {
        const ctes = customerTotalCtes(base.visibility, base.team !== null);
        return getRawManyBounded<PersonTotals>(
            this.scopes.from(ctx, ctes, personRows(), base.params).select('u.*'),
            PEOPLE_CEILING,
        );
    }

    // The administrator's name; an ERP user nobody is linked to yet keeps the ERP name.
    private async names(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const ids = [...new Set(erpIds)];
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ erpId: string; name: string | null }>(
            this.connection,
            ctx,
            `SELECT x."erpId", COALESCE(
                (SELECT NULLIF(btrim(concat_ws(' ', a."firstName", a."lastName")), '') FROM "administrator" a
                    WHERE a."customFieldsErpid" = x."erpId" AND a."deletedAt" IS NULL LIMIT 1),
                (SELECT u."fullName" FROM "erp_user" u WHERE u."erpId" = x."erpId")) AS "name"
             FROM unnest($1::text[]) x("erpId")`,
            [ids],
            ids.length,
        );
        return new Map(rows.flatMap(row => (row.name ? [[row.erpId, row.name]] : [])));
    }
}
