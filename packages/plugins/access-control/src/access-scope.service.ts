import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    Administrator,
    AdministratorService,
    ForbiddenError,
    Logger,
    RequestContext,
} from '@vendure/core';
import { SUPER_ADMIN_ROLE_CODE } from '@vendure/common/lib/shared-constants';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { QueryTooLargeError, partnerOwnerSql } from 'shared';

import { RoleScopeConfigService } from './role-scope-config.service';
import { VisibilityGrantReader } from './visibility-grant-reader.service';
import { ReportingHierarchyService, TEAM_CEILING } from './hierarchy/reporting-hierarchy.service';
import { AccessScope, loggerCtx } from './types';

// Single row-level visibility resolver; do not copy role checks into resolvers or services.
// See docs/access-control.md, layer 3.
interface CounterpartyScopeFields {
    assignedManagerId: string | null;
    departmentId: string | null;
    branchId: string | null;
}

@Injectable()
export class AccessScopeService {
    private scopeCache = new WeakMap<RequestContext, Map<string, Promise<AccessScope>>>();
    private teamCache = new WeakMap<
        RequestContext,
        Map<string, Promise<{ ids: string[]; tooLarge: boolean }>>
    >();

    constructor(
        private administratorService: AdministratorService,
        private roleScopeConfigService: RoleScopeConfigService,
        private grantReader: VisibilityGrantReader,
        private hierarchy?: ReportingHierarchyService,
    ) {}

    // The scope always carries the reporting team; a clause uses it only when the gate asks for it (managerClause withTeam).
    async resolveCounterpartyScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'counterparty');
    }

    async resolveOrderScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'order');
    }

    async resolveTeamVisibilityScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'teamVisibility');
    }

    // PaymentAttempt (plugin-acquiring) is derived from ProformaInvoice via proformaInvoiceId,
    // so it reuses this scope instead of having its own resolvePaymentScope.
    async resolveProformaInvoiceScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'proformaInvoice');
    }

    async resolveSalesPlanScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'salesPlan');
    }

    async resolveTerritoryScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'territory');
    }

    async resolvePartnerScope(ctx: RequestContext): Promise<AccessScope> {
        return this.resolveScope(ctx, 'partner');
    }

    // Kept separate from resource scope: scope 'all' has no departmentId, but teamMembers()
    // needs it to always show real names for same-department colleagues.
    async getOwnDepartmentId(ctx: RequestContext): Promise<string | null> {
        const admin = await this.getAdministrator(ctx);
        const customFields = admin?.customFields as { departmentId?: string | null } | undefined;
        return customFields?.departmentId ?? null;
    }

    // The ERP id the acting administrator was anchored on; null for a login without one (superadmin).
    async getActorErpId(ctx: RequestContext): Promise<string | null> {
        const admin = await this.getAdministrator(ctx);
        const customFields = admin?.customFields as { erpId?: string | null } | undefined;
        return customFields?.erpId ?? null;
    }

    // The acting administrator's id and display name; null for a login without an administrator.
    async getActorAdministrator(ctx: RequestContext): Promise<{ id: string; name: string } | null> {
        const admin = await this.getAdministrator(ctx);
        if (!admin) return null;
        return {
            id: String(admin.id),
            name: `${admin.firstName} ${admin.lastName}`.trim(),
        };
    }

    // All the acting administrator's role codes (a limit is the most permissive among them) and branch.
    async getActorIdentity(
        ctx: RequestContext,
    ): Promise<{ roleCodes: string[]; branchId: string | null }> {
        const admin = await this.getAdministrator(ctx);
        const customFields = admin?.customFields as { branchId?: string | null } | undefined;
        return {
            roleCodes: (admin?.user?.roles ?? []).map(r => r.code).sort(),
            branchId: customFields?.branchId ?? null,
        };
    }

    // Throws ForbiddenError unless the caller's counterparty scope covers this row. Only
    // `branchId` gates 'department' scope; `departmentId` is informational (docs/access-control.md).
    async assertCounterpartyWritable(
        ctx: RequestContext,
        counterparty: CounterpartyScopeFields,
    ): Promise<void> {
        this.assertCounterpartyWritableInScope(
            await this.resolveCounterpartyScope(ctx),
            counterparty,
        );
    }

    // For batch writes that already resolved the scope once.
    assertCounterpartyWritableInScope(
        scope: AccessScope,
        counterparty: CounterpartyScopeFields,
    ): void {
        switch (scope.kind) {
            case 'own':
                // Numeric ID strategy can make administratorId a number; assignedManagerId is varchar.
                if (
                    counterparty.assignedManagerId !==
                        (scope.administratorId != null ? String(scope.administratorId) : null) &&
                    !this.isGrantedManager(scope, counterparty.assignedManagerId)
                ) {
                    throw new ForbiddenError();
                }
                break;
            case 'department':
                // Mirrors the list's SQL `= NULL`: a branchless caller writes nothing.
                if (
                    (scope.branchId == null || counterparty.branchId !== scope.branchId) &&
                    !this.managerIdsOf(scope).includes(String(counterparty.assignedManagerId))
                ) {
                    throw new ForbiddenError();
                }
                break;
            case 'all':
                break;
        }
    }

    // The caller and every subordinate at any depth (administrator ids); empty without an administrator.
    async myTeamAdministratorIds(ctx: RequestContext): Promise<string[]> {
        const admin = await this.getAdministrator(ctx);
        if (!admin) return [];
        if (!this.hierarchy) return [String(admin.id)];
        return (await this.hierarchy.team(ctx, admin.id)).administratorIds;
    }

    // Raw SQL EXISTS, not an entity import: access-control cannot depend on the counterparty plugin.
    // 'Own' = assignedManagerId OR a counterparty_team_member row OR a client linked today to a partner the caller owns OR a granted manager's client.
    applyOwnCounterpartyFilter<T extends ObjectLiteral>(
        qb: SelectQueryBuilder<T>,
        counterpartyAlias: string,
        scope: AccessScope,
    ): void {
        const granted = this.managerClause(scope, counterpartyAlias, 'ownGrantedManagerIds');
        qb.andWhere(
            `(${counterpartyAlias}."assignedManagerId" = :ownScopeAdminId OR EXISTS (
                SELECT 1 FROM counterparty_team_member ctm
                WHERE ctm."counterpartyId" = ${counterpartyAlias}.id::text
                AND ctm."administratorId" = :ownScopeAdminId
            ) OR EXISTS (
                SELECT 1 FROM partner_counterparty pco
                WHERE pco."counterpartyId" = ${counterpartyAlias}.id
                AND pco."validFrom" <= CURRENT_DATE AND (pco."validTo" IS NULL OR pco."validTo" >= CURRENT_DATE)
                AND ${partnerOwnerSql('pco."partnerId"')}::text = :ownScopeAdminId
            )${granted ? ` OR ${granted.sql}` : ''})`,
            {
                ownScopeAdminId:
                    scope.administratorId != null ? String(scope.administratorId) : null,
                ...granted?.params,
            },
        );
    }

    // SQL for "the counterparty belongs to one of the scope's managers": own clients and granted managers; the
    // reporting team only with withTeam, which a read passes and a write lookup never does (#467, #522).
    managerClause(
        scope: AccessScope,
        counterpartyAlias: string,
        param = 'visibleManagerIds',
        withTeam = false,
    ): { sql: string; params: Record<string, string[]> } | null {
        if (withTeam && scope.teamTooLarge) throw new QueryTooLargeError(TEAM_CEILING);
        const ids = this.managerIdsOf(scope);
        const team = withTeam ? (scope.teamManagerIds ?? []) : [];
        const terms: string[] = [];
        const params: Record<string, string[]> = {};
        if (ids.length > 0) {
            terms.push(`${counterpartyAlias}."assignedManagerId" IN (:...${param})`);
            params[param] = ids;
        }
        if (team.length > 0) {
            terms.push(`${counterpartyAlias}."assignedManagerId" = ANY(:${param}Team)`);
            params[`${param}Team`] = team;
        }
        if (terms.length === 0) return null;
        return { sql: terms.length > 1 ? `(${terms.join(' OR ')})` : terms[0], params };
    }

    // The union set besides the primary branch: granted managers, and the caller itself for 'department'.
    private managerIdsOf(scope: AccessScope): string[] {
        const own =
            scope.kind === 'department' && scope.administratorId != null
                ? [String(scope.administratorId)]
                : [];
        return [...own, ...(scope.grantedManagerIds ?? [])];
    }

    // Subordinates at any depth, whatever branch; read visibility (#467); a write may use it only to write its own rows, never the customer.
    private async teamManagerIds(
        ctx: RequestContext,
        administratorId: ID,
    ): Promise<{ ids: string[]; tooLarge: boolean }> {
        if (!this.hierarchy) return { ids: [], tooLarge: false };
        const own = String(administratorId);
        const known = this.teamCache.get(ctx)?.get(own);
        if (known) return known;
        const loaded = this.loadTeam(this.hierarchy, ctx, administratorId, own);
        const byAdmin = this.teamCache.get(ctx) ?? new Map();
        byAdmin.set(own, loaded);
        this.teamCache.set(ctx, byAdmin);
        loaded.catch(() => byAdmin.delete(own));
        return loaded;
    }

    private async loadTeam(
        hierarchy: ReportingHierarchyService,
        ctx: RequestContext,
        administratorId: ID,
        own: string,
    ): Promise<{ ids: string[]; tooLarge: boolean }> {
        try {
            const team = await hierarchy.team(ctx, administratorId);
            return { ids: team.administratorIds.filter(id => id !== own), tooLarge: false };
        } catch (error) {
            if (!(error instanceof QueryTooLargeError)) throw error;
            Logger.warn(`Reporting team of ${own} is too large; team reads are refused`, loggerCtx);
            return { ids: [], tooLarge: true };
        }
    }

    private isGrantedManager(scope: AccessScope, managerId: string | null): boolean {
        return managerId != null && (scope.grantedManagerIds ?? []).includes(managerId);
    }

    // Per-request memo: list resolvers call this per row. A rejected lookup is dropped so a retry re-reads.
    private resolveScope(ctx: RequestContext, resource: string): Promise<AccessScope> {
        let byKey = this.scopeCache.get(ctx);
        if (!byKey) {
            byKey = new Map();
            this.scopeCache.set(ctx, byKey);
        }
        const key = `${String(ctx.activeUserId)}:${resource}`;
        let scope = byKey.get(key);
        if (!scope) {
            scope = this.loadScope(ctx, resource);
            byKey.set(key, scope);
            scope.catch(() => byKey.delete(key));
        }
        return scope;
    }

    private async loadScope(ctx: RequestContext, resource: string): Promise<AccessScope> {
        const admin = await this.getAdministrator(ctx);
        if (!admin) {
            return { kind: 'own' };
        }
        const roles = admin.user.roles;
        if (roles.some(r => r.code === SUPER_ADMIN_ROLE_CODE)) return { kind: 'all' };
        const maxScope = await this.roleScopeConfigService.maxScopeFor(ctx, roles, resource);
        const customFields = admin.customFields as
            | { departmentId?: string | null; branchId?: string | null }
            | undefined;
        if (maxScope === 'all') return { kind: 'all' };
        if (maxScope === 'linked') return { kind: 'linked', administratorId: admin.id };
        const grantedManagerIds = await this.grantReader.activeManagerIds(ctx, String(admin.id));
        if (maxScope === 'department') {
            const team = await this.teamManagerIds(ctx, admin.id);
            return {
                kind: 'department',
                administratorId: admin.id,
                departmentId: customFields?.departmentId ?? undefined,
                branchId: customFields?.branchId ?? undefined,
                grantedManagerIds,
                teamManagerIds: team.ids.length > 0 ? team.ids : undefined,
                teamTooLarge: team.tooLarge || undefined,
            };
        }
        return { kind: 'own', administratorId: admin.id, grantedManagerIds };
    }

    private async getAdministrator(ctx: RequestContext): Promise<Administrator | null> {
        if (!ctx.activeUserId) return null;
        const admin = await this.administratorService.findOneByUserId(ctx, ctx.activeUserId, [
            'user.roles',
        ]);
        return admin ?? null;
    }
}
