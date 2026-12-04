import { Injectable } from '@nestjs/common';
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
import { SLICE_DIMENSIONS, type SliceDimension } from './types';

export interface SliceSetDto {
    id: string;
    uuid: string;
    code: string;
    name: string;
    dimension: SliceDimension;
    // Members valid today.
    activeMemberCount: number;
    createdAt: Date;
}

export interface SliceMemberDto {
    id: string;
    setId: string;
    subjectId: string;
    subjectName: string | null;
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
        const counts = await this.activeCounts(
            ctx,
            page.items.map(item => item.id as number),
        );
        return {
            items: page.items.map(item => this.toDto(item, counts.get(item.id as number) ?? 0)),
            totalItems: page.totalItems,
        };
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
        const counts = await this.activeCounts(ctx, [set.id as number]);
        return this.toDto(set, counts.get(set.id as number) ?? 0);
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
        return this.toDto(await repo.save(new SalesSliceSet({ ...input, code, name })), 0);
    }

    async rename(ctx: RequestContext, setId: number, name: string): Promise<SliceSetDto> {
        const trimmed = name.trim();
        if (!trimmed) throw new UserInputError('A set needs a name');
        const repo = this.connection.getRepository(ctx, SalesSliceSet);
        const set = await this.set(ctx, setId);
        set.name = trimmed;
        const saved = await repo.save(set);
        return this.toDto(saved, (await this.activeCounts(ctx, [setId])).get(setId) ?? 0);
    }

    private async set(ctx: RequestContext, setId: number): Promise<SalesSliceSet> {
        const set = await this.connection
            .getRepository(ctx, SalesSliceSet)
            .findOneBy({ id: setId });
        if (!set) throw new EntityNotFoundError('SalesSliceSet', String(setId));
        return set;
    }

    private async activeCounts(ctx: RequestContext, ids: number[]): Promise<Map<number, number>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ setId: number; count: number }>(
            this.connection,
            ctx,
            `SELECT "setId", COUNT(*)::int AS count FROM "sales_slice_set_member"
              WHERE "setId" = ANY($1) AND "validFrom" <= current_date AND ("validTo" IS NULL OR "validTo" >= current_date)
              GROUP BY "setId"`,
            [ids],
            ids.length,
        );
        return new Map(rows.map(row => [row.setId, row.count]));
    }

    private toDto(set: SalesSliceSet, activeMemberCount: number): SliceSetDto {
        return {
            id: String(set.id),
            uuid: set.uuid,
            code: set.code,
            name: set.name,
            dimension: set.dimension,
            activeMemberCount,
            createdAt: set.createdAt,
        };
    }
}
