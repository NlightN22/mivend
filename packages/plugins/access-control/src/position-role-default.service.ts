import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQueryBounded, findBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { AdministratorRolesService } from './administrator-roles.service';
import { ErpPosition } from './entities/erp-position.entity';
import { PositionRoleDefault } from './entities/position-role-default.entity';
import {
    AdministratorHolding,
    PositionOption,
    PositionRoleProposal,
    proposePositionRoles,
} from './position-role-proposal';
import {
    matchingKeywordRules,
    normalizeKeyword,
    PositionRoleResolution,
    PositionRoleRule,
    PositionRoleRuleKind,
    resolvePositionRole,
} from './position-role-resolution';

const LOCK_KEY = 'position-role-default';

export interface PositionRoleRuleRow extends PositionRoleRule {
    positionName: string | null;
    matchCount: number;
    holderCount: number;
}

export interface PositionRoleRuleInput {
    id?: string | null;
    kind: PositionRoleRuleKind;
    positionErpId?: string | null;
    keyword?: string | null;
    roleCode: string;
    priority?: number | null;
}

export type PositionRoleSuggestion = PositionRoleResolution & { positionName: string | null };

function toRule(row: PositionRoleDefault): PositionRoleRule {
    return {
        id: String(row.id),
        kind: row.kind,
        positionErpId: row.positionErpId,
        keyword: row.keyword,
        roleCode: row.roleCode,
        priority: row.priority,
    };
}

@Injectable()
export class PositionRoleDefaultService {
    constructor(
        private connection: TransactionalConnection,
        private administratorRoles: AdministratorRolesService,
    ) {}

    async rules(ctx: RequestContext): Promise<PositionRoleRule[]> {
        const rows = await findBounded(this.connection.getRepository(ctx, PositionRoleDefault), {
            order: { id: 'ASC' },
        });
        return rows.map(toRule);
    }

    async overview(ctx: RequestContext): Promise<PositionRoleRuleRow[]> {
        const [rules, positions, holders] = await Promise.all([
            this.rules(ctx),
            this.allPositions(ctx),
            this.holderCounts(ctx),
        ]);
        const names = new Map(positions.map(p => [p.erpId, p.name]));
        return rules.map(rule => ({
            ...rule,
            positionName: rule.positionErpId ? (names.get(rule.positionErpId) ?? null) : null,
            matchCount:
                rule.kind === 'position'
                    ? Number(names.has(rule.positionErpId ?? ''))
                    : positions.filter(p => matchingKeywordRules(p.name, [rule]).length > 0).length,
            holderCount: holders.get(rule.positionErpId ?? '') ?? 0,
        }));
    }

    async save(ctx: RequestContext, input: PositionRoleRuleInput): Promise<void> {
        await this.assertAssignable(ctx, input.roleCode);
        const positionErpId = input.kind === 'position' ? (input.positionErpId ?? null) : null;
        let keyword: string | null = null;
        if (input.kind === 'keyword') {
            keyword = this.keywordOf(input.keyword ?? '');
        } else if (!positionErpId) {
            throw new UserInputError('error.position-role-position-required');
        }
        await withAggregateLock(this.connection, ctx, LOCK_KEY, async txCtx => {
            const repo = this.connection.getRepository(txCtx, PositionRoleDefault);
            if (positionErpId) await this.requirePosition(txCtx, positionErpId);
            const existing = input.id
                ? await repo.findOne({ where: { id: input.id } })
                : await repo.findOne({
                      where: positionErpId ? { positionErpId } : { keyword: keyword as string },
                  });
            if (input.id && !existing) throw new UserInputError('error.position-role-not-found');
            if (existing && existing.kind !== input.kind) {
                throw new UserInputError('error.position-role-kind-change');
            }
            const clash = await repo.findOne({
                where: positionErpId ? { positionErpId } : { keyword: keyword as string },
            });
            if (clash && clash.id !== existing?.id) {
                throw new UserInputError('error.position-role-duplicate');
            }
            const row = existing ?? repo.create({ kind: input.kind });
            row.positionErpId = positionErpId;
            row.keyword = keyword;
            row.roleCode = input.roleCode;
            row.priority = input.priority ?? existing?.priority ?? 100;
            await repo.save(row);
        });
    }

    async remove(ctx: RequestContext, id: string): Promise<void> {
        await withAggregateLock(this.connection, ctx, LOCK_KEY, async txCtx => {
            const repo = this.connection.getRepository(txCtx, PositionRoleDefault);
            const row = await repo.findOne({ where: { id } });
            if (!row) throw new UserInputError('error.position-role-not-found');
            await repo.remove(row);
        });
    }

    async suggestForPositions(
        ctx: RequestContext,
        positionErpIds: string[],
    ): Promise<Map<string, PositionRoleSuggestion>> {
        const ids = [...new Set(positionErpIds)];
        if (ids.length === 0) return new Map();
        const [rules, positions] = await Promise.all([
            this.rules(ctx),
            this.connection.getRepository(ctx, ErpPosition).find({ where: { erpId: In(ids) } }),
        ]);
        const names = new Map(positions.map(p => [p.erpId, p.name]));
        return new Map(
            ids.map(id => {
                const name = names.get(id) ?? null;
                return [id, { ...resolvePositionRole(id, name, rules), positionName: name }];
            }),
        );
    }

    async suggestForName(ctx: RequestContext, name: string): Promise<PositionRoleSuggestion> {
        return { ...resolvePositionRole(null, name, await this.rules(ctx)), positionName: name };
    }

    async suggestForAdministrators(
        ctx: RequestContext,
        administratorIds: string[],
    ): Promise<Map<string, PositionRoleSuggestion>> {
        if (administratorIds.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ administratorId: string; positionErpId: string }>(
            this.connection,
            ctx,
            `SELECT "administratorId", "positionErpId" FROM erp_user
              WHERE "administratorId" = ANY($1) AND "positionErpId" IS NOT NULL`,
            [administratorIds],
        );
        const byPosition = await this.suggestForPositions(
            ctx,
            rows.map(r => r.positionErpId),
        );
        return new Map(
            rows.flatMap(r => {
                const s = byPosition.get(r.positionErpId);
                return s ? [[r.administratorId, s] as const] : [];
            }),
        );
    }

    async proposal(ctx: RequestContext): Promise<PositionRoleProposal> {
        const [rules, positions, holdings] = await Promise.all([
            this.rules(ctx),
            this.allPositions(ctx),
            this.holdings(ctx),
        ]);
        return proposePositionRoles(holdings, positions, rules);
    }

    private keywordOf(raw: string): string {
        try {
            return normalizeKeyword(raw);
        } catch {
            throw new UserInputError('error.position-role-keyword-empty');
        }
    }

    private async allPositions(ctx: RequestContext): Promise<PositionOption[]> {
        const rows = await findBounded(this.connection.getRepository(ctx, ErpPosition), {
            order: { name: 'ASC' },
        });
        return rows.map(p => ({ erpId: p.erpId, name: p.name }));
    }

    private async holderCounts(ctx: RequestContext): Promise<Map<string, number>> {
        const rows = await ctxQueryBounded<{ positionErpId: string; total: string }>(
            this.connection,
            ctx,
            `SELECT u."positionErpId", count(DISTINCT a.id) AS total
               FROM erp_user u
               JOIN administrator a ON a.id::text = u."administratorId" AND a."deletedAt" IS NULL
              WHERE u.status = 'linked' AND u."positionErpId" IS NOT NULL
              GROUP BY u."positionErpId"`,
        );
        return new Map(rows.map(r => [r.positionErpId, Number(r.total)]));
    }

    private async holdings(ctx: RequestContext): Promise<AdministratorHolding[]> {
        const assignable = (await this.administratorRoles.assignableRoles(ctx)).map(r => r.code);
        const rows = await ctxQueryBounded<{
            administratorId: string;
            positionErpId: string;
            positionName: string;
            roleCode: string;
        }>(
            this.connection,
            ctx,
            `SELECT a.id::text AS "administratorId", u."positionErpId", p.name AS "positionName", r.code AS "roleCode"
               FROM erp_user u
               JOIN administrator a ON a.id::text = u."administratorId" AND a."deletedAt" IS NULL
               JOIN erp_position p ON p."erpId" = u."positionErpId"
               JOIN user_roles_role ur ON ur."userId" = a."userId"
               JOIN role r ON r.id = ur."roleId"
              WHERE u.status = 'linked' AND r.code = ANY($1)`,
            [assignable],
        );
        const byAdmin = new Map<string, AdministratorHolding>();
        for (const row of rows) {
            const held = byAdmin.get(row.administratorId) ?? {
                administratorId: row.administratorId,
                positionErpId: row.positionErpId,
                positionName: row.positionName,
                roleCodes: [],
            };
            held.roleCodes.push(row.roleCode);
            byAdmin.set(row.administratorId, held);
        }
        return [...byAdmin.values()];
    }

    private async assertAssignable(ctx: RequestContext, roleCode: string): Promise<void> {
        const roles = await this.administratorRoles.assignableRoles(ctx);
        if (!roles.some(r => r.code === roleCode)) {
            throw new UserInputError('error.position-role-role-not-assignable');
        }
    }

    private async requirePosition(ctx: RequestContext, erpId: string): Promise<void> {
        const found = await this.connection
            .getRepository(ctx, ErpPosition)
            .findOne({ where: { erpId } });
        if (!found) throw new UserInputError('error.position-role-position-not-found');
    }
}
