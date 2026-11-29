import { Injectable } from '@nestjs/common';
import { applyMemberFilter, assertKnownMembers, getPageAndCount, getRawManyBounded } from 'shared';
import { ID } from '@vendure/common/lib/shared-types';
import {
    Administrator,
    AdministratorService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { Brackets, In, SelectQueryBuilder } from 'typeorm';
import {
    CustomPermission,
    TeamAdministratorService,
    VisibilityGrant,
    VisibilityGrantReader,
} from '@mivend/plugin-access-control';

export type VisibilityGrantStatus = 'active' | 'scheduled' | 'expired' | 'revoked';

export interface VisibilityGrantRow {
    id: string;
    uuid: string;
    granteeAdministratorId: string;
    granteeName: string;
    managerAdministratorId: string;
    managerName: string;
    subjectKind: string;
    validFrom: Date | null;
    validTo: Date | null;
    reason: string;
    grantedByAdministratorId: string | null;
    grantedByName: string | null;
    revokedAt: Date | null;
    revokedByAdministratorId: string | null;
    createdAt: Date;
    status: VisibilityGrantStatus;
}

export interface VisibilityGrantListArgs {
    granteeAdministratorId?: string;
    granteeIds?: string[];
    excludeGranteeIds?: string[];
    managerIds?: string[];
    excludeManagerIds?: string[];
    statuses?: VisibilityGrantStatus[];
    excludeStatuses?: VisibilityGrantStatus[];
    // Matches the grantee or the manager by name or email.
    search?: string;
    take?: number;
    skip?: number;
}

const MAX_TAKE = 100;
const CANDIDATE_LIMIT = 500;
const ADMIN_MATCH = `(a."firstName" || ' ' || a."lastName") ILIKE :term OR a."emailAddress" ILIKE :term`;

export function grantStatus(row: VisibilityGrant, now: Date): VisibilityGrantStatus {
    if (row.revokedAt) return 'revoked';
    if (row.validFrom && row.validFrom > now) return 'scheduled';
    if (row.validTo && row.validTo <= now) return 'expired';
    return 'active';
}

const STATUS_SQL: Record<VisibilityGrantStatus, string> = {
    revoked: 'g.revokedAt IS NOT NULL',
    scheduled: 'g.revokedAt IS NULL AND g.validFrom > :now',
    expired: 'g.revokedAt IS NULL AND g.validTo <= :now',
    active: 'g.revokedAt IS NULL AND (g.validFrom IS NULL OR g.validFrom <= :now) AND (g.validTo IS NULL OR g.validTo > :now)',
};

function applyStatuses(
    qb: SelectQueryBuilder<VisibilityGrant>,
    args: Pick<VisibilityGrantListArgs, 'statuses' | 'excludeStatuses'>,
    now: Date,
): void {
    assertKnownMembers(args.statuses, STATUS_SQL);
    assertKnownMembers(args.excludeStatuses, STATUS_SQL);
    const any = (list: VisibilityGrantStatus[]): string =>
        list.map(s => `COALESCE((${STATUS_SQL[s]}), false)`).join(' OR ');
    if (args.statuses?.length) qb.andWhere(`(${any(args.statuses)})`, { now });
    if (args.excludeStatuses?.length) qb.andWhere(`NOT (${any(args.excludeStatuses)})`, { now });
}

// A caller without ManageAccessControl sees grants they made or whose grantee is in their team.
@Injectable()
export class VisibilityGrantQueryService {
    constructor(
        private connection: TransactionalConnection,
        private administratorService: AdministratorService,
        private teamService: TeamAdministratorService,
        private reader: VisibilityGrantReader,
    ) {}

    async findPage(
        ctx: RequestContext,
        args: VisibilityGrantListArgs,
    ): Promise<{ items: VisibilityGrantRow[]; totalItems: number }> {
        const now = new Date();
        const qb = this.connection.getRepository(ctx, VisibilityGrant).createQueryBuilder('g');
        if (args.granteeAdministratorId) {
            qb.andWhere('g.granteeAdministratorId = :grantee', {
                grantee: String(args.granteeAdministratorId),
            });
        }
        applyMemberFilter(qb, 'g.granteeAdministratorId', 'grantee', {
            in: args.granteeIds,
            notIn: args.excludeGranteeIds,
        });
        applyMemberFilter(qb, 'g.subjectRef', 'manager', {
            in: args.managerIds,
            notIn: args.excludeManagerIds,
        });
        if (args.search?.trim()) {
            qb.andWhere(
                `(g.granteeAdministratorId IN (SELECT a.id::text FROM administrator a WHERE ${ADMIN_MATCH})
                  OR g.subjectRef IN (SELECT a.id::text FROM administrator a WHERE ${ADMIN_MATCH}))`,
                { term: `%${args.search.trim()}%` },
            );
        }
        applyStatuses(qb, args, now);
        if (!ctx.userHasPermissions([CustomPermission.ManageAccessControl.Permission])) {
            await this.restrictToCaller(ctx, qb);
        }
        const { items: rows, totalItems } = await getPageAndCount(
            qb.orderBy('g.createdAt', 'DESC').addOrderBy('g.id', 'DESC'),
            Math.min(args.take ?? 25, MAX_TAKE),
            args.skip ?? 0,
        );
        return { totalItems, items: await this.toRows(ctx, rows) };
    }

    private async toRows(
        ctx: RequestContext,
        rows: VisibilityGrant[],
    ): Promise<VisibilityGrantRow[]> {
        const now = new Date();
        const names = await this.names(ctx, rows);
        return rows.map(row => ({
            id: String(row.id),
            uuid: row.uuid,
            granteeAdministratorId: row.granteeAdministratorId,
            granteeName: names.get(row.granteeAdministratorId) ?? row.granteeAdministratorId,
            managerAdministratorId: row.subjectRef,
            managerName: names.get(row.subjectRef) ?? row.subjectRef,
            subjectKind: row.subjectKind,
            validFrom: row.validFrom,
            validTo: row.validTo,
            reason: row.reason,
            grantedByAdministratorId: row.grantedByAdministratorId,
            grantedByName: row.grantedByAdministratorId
                ? (names.get(row.grantedByAdministratorId) ?? null)
                : null,
            revokedAt: row.revokedAt,
            revokedByAdministratorId: row.revokedByAdministratorId,
            createdAt: row.createdAt,
            status: grantStatus(row, now),
        }));
    }

    // Same rule as the writer: everyone for ManageAccessControl, else the caller's team and own granted managers.
    async findCandidates(ctx: RequestContext): Promise<Administrator[]> {
        const repo = this.connection.getRepository(ctx, Administrator);
        if (ctx.userHasPermissions([CustomPermission.ManageAccessControl.Permission])) {
            return repo.find({ order: { id: 'ASC' }, take: CANDIDATE_LIMIT });
        }
        const actor = ctx.activeUserId
            ? await this.administratorService.findOneByUserId(ctx, ctx.activeUserId)
            : undefined;
        const team = await this.teamService.findTeam(ctx);
        const granted = actor ? await this.reader.activeManagerIds(ctx, String(actor.id)) : [];
        const known = new Set(team.map(a => String(a.id)));
        const extra = granted.filter(id => !known.has(id));
        const grantedAdmins = extra.length ? await repo.find({ where: { id: In(extra) } }) : [];
        return [...team, ...grantedAdmins];
    }

    // History reads use the list rule, so a grant hidden from the list has no visible audit trail either.
    async visibleIds(ctx: RequestContext, ids: string[]): Promise<Set<string>> {
        const numeric = ids.map(Number).filter(Number.isInteger);
        if (numeric.length === 0) return new Set();
        const qb = this.connection
            .getRepository(ctx, VisibilityGrant)
            .createQueryBuilder('g')
            .select('g.id', 'id')
            .where('g.id IN (:...ids)', { ids: numeric });
        if (!ctx.userHasPermissions([CustomPermission.ManageAccessControl.Permission])) {
            await this.restrictToCaller(ctx, qb);
        }
        const rows = await getRawManyBounded<{ id: number }>(qb, numeric.length);
        return new Set(rows.map(r => String(r.id)));
    }

    // Read back after a write by the writer itself, so no caller restriction applies.
    async findOne(ctx: RequestContext, id: ID): Promise<VisibilityGrantRow> {
        const row = await this.connection
            .getRepository(ctx, VisibilityGrant)
            .findOneOrFail({ where: { id } });
        return (await this.toRows(ctx, [row]))[0];
    }

    private async restrictToCaller(
        ctx: RequestContext,
        qb: SelectQueryBuilder<VisibilityGrant>,
    ): Promise<void> {
        const actor = ctx.activeUserId
            ? await this.administratorService.findOneByUserId(ctx, ctx.activeUserId)
            : undefined;
        const team = (await this.teamService.findTeam(ctx)).map(a => String(a.id));
        qb.andWhere(
            new Brackets(b => {
                b.where('g.grantedByAdministratorId = :actor', {
                    actor: actor ? String(actor.id) : null,
                });
                if (team.length > 0) b.orWhere('g.granteeAdministratorId IN (:...team)', { team });
            }),
        );
    }

    private async names(
        ctx: RequestContext,
        rows: VisibilityGrant[],
    ): Promise<Map<string, string>> {
        const ids = new Set<string>();
        for (const row of rows) {
            ids.add(row.granteeAdministratorId);
            ids.add(row.subjectRef);
            if (row.grantedByAdministratorId) ids.add(row.grantedByAdministratorId);
        }
        if (ids.size === 0) return new Map();
        const admins = await this.connection
            .getRepository(ctx, Administrator)
            .find({ where: { id: In([...ids]) }, withDeleted: true });
        return new Map(admins.map(a => [String(a.id), `${a.firstName} ${a.lastName}`.trim()]));
    }
}
