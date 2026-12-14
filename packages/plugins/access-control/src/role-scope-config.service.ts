import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, Role, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { DEFAULT_ROLES } from './default-roles';
import { RoleAccessScope } from './entities/role-access-scope.entity';
import { AccessScopeKind, loggerCtx } from './types';

const SCOPE_RANK: Record<AccessScopeKind, number> = { linked: 0, own: 1, department: 2, all: 3 };

export interface AccessScopeConfig {
    [resource: string]: AccessScopeKind;
}

function parseAccessScopeConfig(row: RoleAccessScope): AccessScopeConfig | null {
    try {
        return JSON.parse(row.accessScopeConfig) as AccessScopeConfig;
    } catch {
        Logger.warn(`Role "${row.roleCode}" has invalid accessScopeConfig JSON`, loggerCtx);
        return null;
    }
}

// Scope lives in a side table keyed by Role.code: Vendure's Role entity has no customFields.
// Not a Permission, so it replaces the ReadOwnX/ReadDepartmentX/ReadAllX permission triplets.
@Injectable()
export class RoleScopeConfigService {
    constructor(private connection: TransactionalConnection) {}

    async maxScopeFor(
        ctx: RequestContext,
        roles: Role[],
        resource: string,
    ): Promise<AccessScopeKind> {
        if (roles.length === 0) return 'own';
        const rows = await findBounded(
            this.connection.getRepository(ctx, RoleAccessScope),
            { where: { roleCode: In(roles.map(role => role.code)) } },
            roles.length,
        );
        let best: AccessScopeKind | undefined;
        for (const row of rows) {
            const config = parseAccessScopeConfig(row);
            const kind = config?.[resource];
            if (kind === 'linked' && resource !== 'partner') continue;
            if (kind && (!best || SCOPE_RANK[kind] > SCOPE_RANK[best])) {
                best = kind;
            }
        }
        return best ?? 'own';
    }

    async roleCodesWithScope(
        ctx: RequestContext,
        resource: string,
        kind: AccessScopeKind,
    ): Promise<string[]> {
        const rows = await findBounded(this.connection.getRepository(ctx, RoleAccessScope));
        return rows
            .filter(row => parseAccessScopeConfig(row)?.[resource] === kind)
            .map(row => row.roleCode);
    }

    // setScopeFor writes config unvalidated, so reads must go through parseAccessScopeConfig.
    async getScopeFor(ctx: RequestContext, roleCode: string): Promise<AccessScopeConfig | null> {
        const row = await this.connection
            .getRepository(ctx, RoleAccessScope)
            .findOne({ where: { roleCode } });
        return row ? parseAccessScopeConfig(row) : null;
    }

    // Reports absent or unparseable rows only; a config edited to other valid values is intentional.
    async getProvisioningStatus(
        ctx: RequestContext,
    ): Promise<Array<{ roleCode: string; missing: boolean }>> {
        const rows = await findBounded(this.connection.getRepository(ctx, RoleAccessScope));
        const rowByCode = new Map(rows.map(row => [row.roleCode, row]));
        return DEFAULT_ROLES.map(definition => {
            const row = rowByCode.get(definition.code);
            return { roleCode: definition.code, missing: !row || !parseAccessScopeConfig(row) };
        });
    }

    async createScopeIfMissing(
        ctx: RequestContext,
        roleCode: string,
        config: AccessScopeConfig,
    ): Promise<void> {
        await this.connection
            .getRepository(ctx, RoleAccessScope)
            .createQueryBuilder()
            .insert()
            .values({ roleCode, accessScopeConfig: JSON.stringify(config) })
            .orIgnore()
            .execute();
    }

    async setScopeFor(
        ctx: RequestContext,
        roleCode: string,
        config: AccessScopeConfig,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, RoleAccessScope);
        let row = await repo.findOne({ where: { roleCode } });
        if (row) {
            row.accessScopeConfig = JSON.stringify(config);
        } else {
            row = repo.create({ roleCode, accessScopeConfig: JSON.stringify(config) });
        }
        await repo.save(row);
    }
}
