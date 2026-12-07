import { Injectable } from '@nestjs/common';
import { applyMemberFilter, assertFilterValues, assertKnownMembers, getPageAndCount } from 'shared';
import {
    Administrator,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';

import { AccessScopeService } from './access-scope.service';
import { CustomPermission } from './custom-permission';
import { DepartmentService } from './department.service';
import { ErpUserService } from './erp-user.service';
import { PositionService } from './position.service';
import { TeamAdministratorService } from './team-administrator.service';

// Disjoint: inactive (soft-deleted), unassigned (live, no department), active (live, in a department).
export type TeamDirectoryStatus = 'active' | 'inactive' | 'unassigned';

export interface TeamDirectoryListOptions {
    skip?: number | null;
    take?: number | null;
    search?: string | null;
    filter?: {
        departmentIds?: string[] | null;
        excludeDepartmentIds?: string[] | null;
        branchIds?: string[] | null;
        excludeBranchIds?: string[] | null;
        roleCodes?: string[] | null;
        excludeRoleCodes?: string[] | null;
        statuses?: TeamDirectoryStatus[] | null;
        excludeStatuses?: TeamDirectoryStatus[] | null;
    } | null;
}

export interface TeamDirectoryMember {
    id: string;
    erpId: string | null;
    firstName: string | null;
    lastName: string | null;
    active: boolean;
    roleCodes: string[];
    departmentId: string | null;
    departmentName: string | null;
    branchId: string | null;
    positionId: string | null;
    position: string | null;
}

interface AdministratorCustomFields {
    departmentId?: string | null;
    branchId?: string | null;
    erpId?: string | null;
}

const DEPARTMENT = 'a.customFields.departmentId';
const STATUS_SQL: Record<TeamDirectoryStatus, string> = {
    active: `a.deletedAt IS NULL AND ${DEPARTMENT} IS NOT NULL`,
    inactive: 'a.deletedAt IS NOT NULL',
    unassigned: `a.deletedAt IS NULL AND ${DEPARTMENT} IS NULL`,
};
const MAX_TAKE = 100;

@Injectable()
export class TeamDirectoryService {
    constructor(
        private connection: TransactionalConnection,
        private teamAdministratorService: TeamAdministratorService,
        private accessScopeService: AccessScopeService,
        private departmentService: DepartmentService,
        private erpUserService: ErpUserService,
        private positionService: PositionService,
    ) {}

    // Soft-deleted rows are returned only to ManageAdministratorLifecycle holders.
    // Names outside the caller's department are null unless teamVisibility is 'all'; search must skip hidden names so it cannot leak them.
    async findPage(
        ctx: RequestContext,
        options: TeamDirectoryListOptions = {},
    ): Promise<PaginatedList<TeamDirectoryMember>> {
        const branch = await this.teamAdministratorService.resolveBranch(ctx);
        if (branch.kind === 'none') return { items: [], totalItems: 0 };
        const [ownDepartmentId, visibility] = await Promise.all([
            this.accessScopeService.getOwnDepartmentId(ctx),
            this.accessScopeService.resolveTeamVisibilityScope(ctx),
        ]);
        const nameVisibleToAll = visibility.kind === 'all';
        const seesInactive = ctx.userHasPermissions([
            CustomPermission.ManageAdministratorLifecycle.Permission,
        ]);
        const only = options.filter?.statuses;
        if (!seesInactive && only?.length && only.every(s => s === 'inactive'))
            return { items: [], totalItems: 0 };
        const qb = this.connection.getRepository(ctx, Administrator).createQueryBuilder('a');
        if (!seesInactive) qb.andWhere('a.deletedAt IS NULL');
        if (branch.kind === 'branch') {
            const byBranch =
                branch.branchId == null ? 'FALSE' : 'a.customFields.branchId = :scopeBranch';
            const byHierarchy = branch.subordinateIds.length
                ? 'a.id IN (:...scopeSubordinates)'
                : 'FALSE';
            qb.andWhere(`(${byBranch} OR ${byHierarchy})`, {
                scopeBranch: branch.branchId,
                scopeSubordinates: branch.subordinateIds,
            });
        }
        this.applyFilter(qb, options);
        const subordinates = branch.kind === 'branch' ? branch.subordinateIds : [];
        this.applySearch(qb, options.search, nameVisibleToAll, ownDepartmentId, subordinates);
        const take = Math.min(options.take ?? 20, MAX_TAKE);
        const { items: admins, totalItems } = await getPageAndCount(
            qb,
            take,
            options.skip ?? 0,
            q =>
                q
                    .leftJoinAndSelect('a.user', 'user')
                    .leftJoinAndSelect('user.roles', 'role')
                    .orderBy('a.id', 'ASC'),
        );
        const items = await this.toMembers(
            ctx,
            admins,
            nameVisibleToAll,
            ownDepartmentId,
            new Set(subordinates),
        );
        return { items, totalItems };
    }

    private applyFilter(
        qb: SelectQueryBuilder<Administrator>,
        options: TeamDirectoryListOptions,
    ): void {
        const f = options.filter ?? {};
        applyMemberFilter(qb, DEPARTMENT, 'department', {
            in: f.departmentIds,
            notIn: f.excludeDepartmentIds,
        });
        applyMemberFilter(qb, 'a.customFields.branchId', 'branch', {
            in: f.branchIds,
            notIn: f.excludeBranchIds,
        });
        this.applyRoles(qb, f.roleCodes, f.excludeRoleCodes);
        assertKnownMembers(f.statuses, STATUS_SQL);
        assertKnownMembers(f.excludeStatuses, STATUS_SQL);
        const predicates = (list: TeamDirectoryStatus[]): string =>
            list.map(s => `(${STATUS_SQL[s]})`).join(' OR ');
        if (f.statuses?.length) qb.andWhere(`(${predicates(f.statuses)})`);
        if (f.excludeStatuses?.length) qb.andWhere(`NOT (${predicates(f.excludeStatuses)})`);
    }

    // The empty string is "no role": a member without any role row.
    private applyRoles(
        qb: SelectQueryBuilder<Administrator>,
        include?: string[] | null,
        exclude?: string[] | null,
    ): void {
        assertFilterValues(include, exclude);
        const hasRole = (cond: string): string =>
            'EXISTS (SELECT 1 FROM user_roles_role ur INNER JOIN role r ON r.id = ur."roleId" ' +
            `WHERE ur."userId" = "a"."userId"${cond})`;
        const withCodes = hasRole(' AND r.code IN (:...roleCodes)');
        const anyRole = hasRole('');
        if (include?.length) {
            const codes = include.filter(c => c !== '');
            const none = codes.length !== include.length;
            const parts = [
                ...(codes.length ? [withCodes] : []),
                ...(none ? [`NOT ${anyRole}`] : []),
            ];
            qb.andWhere(`(${parts.join(' OR ')})`, { roleCodes: codes });
        }
        if (exclude?.length) {
            const codes = exclude.filter(c => c !== '');
            const none = codes.length !== exclude.length;
            const parts = [
                ...(codes.length
                    ? [`NOT ${hasRole(' AND r.code IN (:...excludeRoleCodes)')}`]
                    : []),
                ...(none ? [anyRole] : []),
            ];
            qb.andWhere(`(${parts.join(' AND ')})`, { excludeRoleCodes: codes });
        }
    }

    private applySearch(
        qb: SelectQueryBuilder<Administrator>,
        search: string | null | undefined,
        nameVisibleToAll: boolean,
        ownDepartmentId: string | null,
        subordinateIds: string[],
    ): void {
        const term = search?.trim();
        if (!term) return;
        const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
        const ownDepartment =
            ownDepartmentId != null ? `${DEPARTMENT} = :ownDepartmentId` : 'FALSE';
        const bySubordinate = subordinateIds.length ? 'a.id IN (:...nameSubordinates)' : 'FALSE';
        const nameVisible = nameVisibleToAll ? 'TRUE' : `(${ownDepartment} OR ${bySubordinate})`;
        qb.andWhere(
            `(a.customFields.erpId ILIKE :pattern OR (${nameVisible} AND ` +
                `concat_ws(' ', a.firstName, a.lastName) ILIKE :pattern))`,
            { pattern, ownDepartmentId, nameSubordinates: subordinateIds },
        );
    }

    private async toMembers(
        ctx: RequestContext,
        admins: Administrator[],
        nameVisibleToAll: boolean,
        ownDepartmentId: string | null,
        subordinateIds: Set<string>,
    ): Promise<TeamDirectoryMember[]> {
        const erpIds = admins.flatMap(a => {
            const erpId = (a.customFields as AdministratorCustomFields | undefined)?.erpId;
            return erpId ? [erpId] : [];
        });
        const positionByErpId = await this.erpUserService.findPositionErpIds(ctx, erpIds);
        const [positionNames, departments] = await Promise.all([
            this.positionService.findNamesByErpIds(ctx, [...new Set(positionByErpId.values())]),
            this.departmentService.findAll(ctx),
        ]);
        const departmentNames = new Map(departments.map(d => [d.erpId, d.name]));
        return admins.map(a => {
            const fields = (a.customFields ?? {}) as AdministratorCustomFields;
            const departmentId = fields.departmentId ?? null;
            const nameVisible =
                nameVisibleToAll ||
                subordinateIds.has(String(a.id)) ||
                (ownDepartmentId != null && departmentId === ownDepartmentId);
            const positionId = positionByErpId.get(fields.erpId ?? '') ?? null;
            return {
                id: String(a.id),
                erpId: fields.erpId ?? null,
                firstName: nameVisible ? a.firstName : null,
                lastName: nameVisible ? a.lastName : null,
                active: a.deletedAt == null,
                roleCodes: a.user?.roles?.map(r => r.code) ?? [],
                departmentId,
                departmentName: departmentId ? (departmentNames.get(departmentId) ?? null) : null,
                branchId: fields.branchId ?? null,
                positionId,
                position: positionId ? (positionNames.get(positionId) ?? null) : null,
            };
        });
    }
}
