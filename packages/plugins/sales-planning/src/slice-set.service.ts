import { Injectable } from '@nestjs/common';
import { todayIso } from '@mivend/plugin-territories';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { clampSkip, clampTake, ctxQueryBounded, getPageAndCount } from 'shared';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { resolveCode } from './kpi-rules';
import { likeTerm } from './slice-subject-sources.service';
import { SalesSliceSetApproval } from './entities/sales-slice-set-approval.entity';
import {
    SLICE_DIMENSIONS,
    type SliceDimension,
    type SliceSetApprovalStatus,
    type SliceSetState,
} from './types';

export interface SliceSetDto {
    id: string;
    uuid: string;
    code: string;
    name: string;
    dimension: SliceDimension;
    // Members valid today.
    activeMemberCount: number;
    // Product rules valid today (product sets only).
    activeRuleCount: number;
    createdAt: Date;
    status: SliceSetState;
    approval: SliceSetApprovalDto | null;
}

export interface SliceSetApprovalDto {
    number: string;
    status: SliceSetApprovalStatus;
    comment: string | null;
    decidedAt: Date | null;
}

export interface SliceMemberDto {
    id: string;
    setId: string;
    subjectId: string;
    subjectName: string | null;
    subjectPath: string;
    subjectDepth: number;
    validFrom: Date;
    validTo: Date | null;
}

export interface SliceMemberInput {
    subjectId: string;
    validFrom: Date;
    validTo?: Date | null;
}

export const setLockKey = (setId: number): string => `slice-set:${setId}`;

// Central definition of the slices a KPI counts; edited by the owner of the plan KPIs only.
@Injectable()
export class SliceSetService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: {
            take?: number | null;
            skip?: number | null;
            search?: string | null;
            dimension?: SliceDimension | null;
        },
    ): Promise<{ items: SliceSetDto[]; totalItems: number }> {
        const qb = this.connection.getRepository(ctx, SalesSliceSet).createQueryBuilder('s');
        const term = options.search?.trim();
        if (term) {
            qb.andWhere("(s.name ILIKE :term ESCAPE '\\' OR s.code ILIKE :term ESCAPE '\\')", {
                term: likeTerm(term),
            });
        }
        if (options.dimension)
            qb.andWhere('s.dimension = :dimension', { dimension: options.dimension });
        qb.orderBy('s.name', 'ASC').addOrderBy('s.id', 'ASC');
        const page = await getPageAndCount(
            qb,
            clampTake(options.take ?? undefined),
            clampSkip(options.skip ?? undefined),
        );
        return { items: await this.toDtos(ctx, page.items), totalItems: page.totalItems };
    }

    async read(
        ctx: RequestContext,
        key: { id?: string | number | null; code?: string | null },
    ): Promise<SliceSetDto> {
        const byId = key.id !== undefined && key.id !== null;
        const byCode = key.code !== undefined && key.code !== null;
        if (byId === byCode) throw new UserInputError('Pass exactly one of id or code');
        const id = Number(key.id);
        const where = byCode ? { code: key.code as string } : { id };
        const set =
            byId && !Number.isInteger(id)
                ? null
                : await this.connection.getRepository(ctx, SalesSliceSet).findOneBy(where);
        if (!set) throw new EntityNotFoundError('SalesSliceSet', String(key.code ?? key.id));
        return (await this.toDtos(ctx, [set]))[0];
    }

    async create(
        ctx: RequestContext,
        input: { code?: string | null; name: string; dimension: SliceDimension },
    ): Promise<SliceSetDto> {
        if (!SLICE_DIMENSIONS.includes(input.dimension))
            throw new UserInputError('Unknown dimension');
        const name = input.name.trim();
        if (!name) throw new UserInputError('A set needs a name');
        const repo = this.connection.getRepository(ctx, SalesSliceSet);
        const code = await resolveCode(
            input.code,
            name,
            'Set',
            async candidate => !!(await repo.findOneBy({ code: candidate })),
        );
        const saved = await repo.save(new SalesSliceSet({ ...input, code, name }));
        return (await this.toDtos(ctx, [saved]))[0];
    }

    async rename(ctx: RequestContext, setId: number, name: string): Promise<SliceSetDto> {
        const trimmed = name.trim();
        if (!trimmed) throw new UserInputError('A set needs a name');
        const repo = this.connection.getRepository(ctx, SalesSliceSet);
        const set = await this.set(ctx, setId);
        set.name = trimmed;
        return (await this.toDtos(ctx, [await repo.save(set)]))[0];
    }

    private async set(ctx: RequestContext, setId: number): Promise<SalesSliceSet> {
        const set = await this.connection
            .getRepository(ctx, SalesSliceSet)
            .findOneBy({ id: setId });
        if (!set) throw new EntityNotFoundError('SalesSliceSet', String(setId));
        return set;
    }

    private async toDtos(
        ctx: RequestContext,
        sets: readonly SalesSliceSet[],
    ): Promise<SliceSetDto[]> {
        const ids = sets.map(set => set.id as number);
        const members = await this.activeCounts(ctx, ids, 'sales_slice_set_member', '<=');
        const rules = await this.activeCounts(ctx, ids, 'sales_slice_set_rule', '<');
        const approvals = await this.latestApprovals(ctx, ids);
        return sets.map(set => ({
            id: String(set.id),
            uuid: set.uuid,
            code: set.code,
            name: set.name,
            dimension: set.dimension,
            activeMemberCount: members.get(set.id as number) ?? 0,
            activeRuleCount: rules.get(set.id as number) ?? 0,
            createdAt: set.createdAt,
            status: set.status,
            approval: approvals.get(set.id as number) ?? null,
        }));
    }

    private async latestApprovals(
        ctx: RequestContext,
        ids: number[],
    ): Promise<Map<number, SliceSetApprovalDto>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<SalesSliceSetApproval>(
            this.connection,
            ctx,
            `SELECT DISTINCT ON ("setId") "setId", number, status, comment, "decidedAt"
               FROM sales_slice_set_approval WHERE "setId" = ANY($1) ORDER BY "setId", id DESC`,
            [ids],
            ids.length,
        );
        return new Map(
            rows.map(r => [
                r.setId,
                { number: r.number, status: r.status, comment: r.comment, decidedAt: r.decidedAt },
            ]),
        );
    }

    // A member's validTo is its last day, a rule's validTo the first day it no longer applies.
    private async activeCounts(
        ctx: RequestContext,
        ids: number[],
        table: 'sales_slice_set_member' | 'sales_slice_set_rule',
        untilBefore: '<=' | '<',
    ): Promise<Map<number, number>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ setId: number; count: number }>(
            this.connection,
            ctx,
            `SELECT "setId", COUNT(*)::int AS count FROM "${table}"
              WHERE "setId" = ANY($1) AND "validFrom" <= $2 AND ("validTo" IS NULL OR $2 ${untilBefore} "validTo")
              GROUP BY "setId"`,
            [ids, todayIso()],
            ids.length,
        );
        return new Map(rows.map(row => [row.setId, row.count]));
    }
}
