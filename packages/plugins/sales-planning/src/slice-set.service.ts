import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import {
    clampSkip,
    clampTake,
    ctxQueryBounded,
    findBounded,
    getPageAndCount,
    withAggregateLock,
} from 'shared';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetMember } from './entities/sales-slice-set-member.entity';
import { assertCode, assertWindow, isMonthEnd, isMonthStart, overlaps } from './kpi-rules';
import { SliceSubjectSourcesService, likeTerm } from './slice-subject-sources.service';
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

const MEMBERS_PER_CALL = 500;
const MEMBERS_CEILING = 20_000;
const NAME_MATCH_CEILING = 1_000;
const day = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
export const setLockKey = (setId: number): string => `slice-set:${setId}`;

// Central definition of the slices a KPI counts; edited by the owner of the plan KPIs only.
@Injectable()
export class SliceSetService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sources: SliceSubjectSourcesService,
    ) {}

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

    async create(
        ctx: RequestContext,
        input: { code: string; name: string; dimension: SliceDimension },
    ): Promise<SliceSetDto> {
        assertCode(input.code, 'Set');
        if (!SLICE_DIMENSIONS.includes(input.dimension))
            throw new UserInputError('Unknown dimension');
        const name = input.name.trim();
        if (!name) throw new UserInputError('A set needs a name');
        const repo = this.connection.getRepository(ctx, SalesSliceSet);
        if (await repo.findOneBy({ code: input.code })) {
            throw new UserInputError('A set with this code already exists');
        }
        return this.toDto(await repo.save(new SalesSliceSet({ ...input, name })), 0);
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

    async members(
        ctx: RequestContext,
        setId: number,
        options: {
            take?: number | null;
            skip?: number | null;
            search?: string | null;
            asOf?: Date | null;
        },
    ): Promise<{ items: SliceMemberDto[]; totalItems: number }> {
        const set = await this.set(ctx, setId);
        const qb = this.connection
            .getRepository(ctx, SalesSliceSetMember)
            .createQueryBuilder('m')
            .where('m.setId = :setId', { setId });
        const term = options.search?.trim();
        if (term) {
            const ids = await this.idsByName(ctx, set.dimension, term);
            qb.andWhere('(m.subjectId IN (:...ids) OR m.subjectId = :term)', {
                ids: ids.length ? ids : [''],
                term,
            });
        }
        if (options.asOf) {
            qb.andWhere('m.validFrom <= :asOf AND (m.validTo IS NULL OR m.validTo >= :asOf)', {
                asOf: day(options.asOf),
            });
        }
        qb.orderBy('m.validFrom', 'DESC').addOrderBy('m.id', 'ASC');
        const page = await getPageAndCount(
            qb,
            clampTake(options.take ?? undefined),
            clampSkip(options.skip ?? undefined),
        );
        const names = await this.sources.names(
            ctx,
            set.dimension,
            page.items.map(item => item.subjectId),
        );
        return {
            items: page.items.map(item => this.memberDto(item, names)),
            totalItems: page.totalItems,
        };
    }

    // Whole months only, so a month has one set of members; a subject cannot be a member twice in the same time.
    async addMembers(
        ctx: RequestContext,
        setId: number,
        inputs: readonly SliceMemberInput[],
    ): Promise<SliceMemberDto[]> {
        if (inputs.length === 0 || inputs.length > MEMBERS_PER_CALL) {
            throw new UserInputError(`Add 1 to ${MEMBERS_PER_CALL} members at a time`);
        }
        const set = await this.set(ctx, setId);
        const wanted = inputs.map(input => ({
            subjectId: input.subjectId,
            from: day(input.validFrom),
            to: input.validTo ? day(input.validTo) : null,
        }));
        for (const member of wanted) {
            assertWindow(member.from, member.to);
            if (!isMonthStart(member.from) || (member.to !== null && !isMonthEnd(member.to))) {
                throw new UserInputError(
                    'A member starts on the first day of a month and ends on the last day of one',
                );
            }
        }
        const unknown = await this.sources.unknown(
            ctx,
            set.dimension,
            wanted.map(m => m.subjectId),
        );
        if (unknown.length > 0)
            throw new UserInputError(`Unknown ${set.dimension}: ${unknown.slice(0, 5).join(', ')}`);
        return withAggregateLock(this.connection, ctx, setLockKey(setId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesSliceSetMember);
            const existing = await findBounded(repo, { where: { setId } }, MEMBERS_CEILING);
            const taken: Array<{ subjectId: string; from: string; to: string | null }> = [
                ...existing.map(row => ({
                    subjectId: row.subjectId,
                    from: row.validFrom,
                    to: row.validTo,
                })),
            ];
            for (const member of wanted) {
                const clash = taken.some(
                    row =>
                        row.subjectId === member.subjectId &&
                        overlaps(row.from, row.to, member.from, member.to ?? '9999-12-31'),
                );
                if (clash)
                    throw new UserInputError(
                        `${member.subjectId} is already a member in that time`,
                    );
                taken.push(member);
            }
            const saved = await repo.save(
                wanted.map(
                    m =>
                        new SalesSliceSetMember({
                            setId,
                            subjectId: m.subjectId,
                            validFrom: m.from,
                            validTo: m.to,
                        }),
                ),
                { chunk: 1000 },
            );
            const names = await this.sources.names(
                txCtx,
                set.dimension,
                wanted.map(m => m.subjectId),
            );
            return saved.map(row => this.memberDto(row, names));
        });
    }

    // Ends a member on the last day of a month, earlier than it ended before; history is never rewritten.
    async endMember(ctx: RequestContext, memberId: number, validTo: Date): Promise<SliceMemberDto> {
        const member = await this.memberRow(ctx, memberId);
        return withAggregateLock(this.connection, ctx, setLockKey(member.setId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesSliceSetMember);
            const row = await repo.findOneByOrFail({ id: memberId });
            const to = day(validTo);
            if (!isMonthEnd(to) || to < row.validFrom)
                throw new UserInputError(
                    'End on the last day of a month, not before the member starts',
                );
            if (row.validTo !== null && to >= row.validTo)
                throw new UserInputError('A member can only be ended earlier');
            row.validTo = to;
            const set = await this.set(txCtx, row.setId);
            const names = await this.sources.names(txCtx, set.dimension, [row.subjectId]);
            return this.memberDto(await repo.save(row), names);
        });
    }

    // Only a member that has not started yet can be removed; one that has started is ended.
    async removeMember(ctx: RequestContext, memberId: number): Promise<boolean> {
        const member = await this.memberRow(ctx, memberId);
        return withAggregateLock(this.connection, ctx, setLockKey(member.setId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesSliceSetMember);
            const row = await repo.findOneByOrFail({ id: memberId });
            if (row.validFrom <= new Date().toISOString().slice(0, 10)) {
                throw new UserInputError('A member that has started is ended, not removed');
            }
            await repo.delete({ id: memberId });
            return true;
        });
    }

    private async set(ctx: RequestContext, setId: number): Promise<SalesSliceSet> {
        const set = await this.connection
            .getRepository(ctx, SalesSliceSet)
            .findOneBy({ id: setId });
        if (!set) throw new EntityNotFoundError('SalesSliceSet', String(setId));
        return set;
    }

    private async memberRow(ctx: RequestContext, memberId: number): Promise<SalesSliceSetMember> {
        const row = await this.connection
            .getRepository(ctx, SalesSliceSetMember)
            .findOneBy({ id: memberId });
        if (!row) throw new EntityNotFoundError('SalesSliceSetMember', String(memberId));
        return row;
    }

    private async idsByName(
        ctx: RequestContext,
        dimension: SliceDimension,
        term: string,
    ): Promise<string[]> {
        const found = await this.sources.search(ctx, dimension, term, NAME_MATCH_CEILING);
        return found.map(option => option.subjectId);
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

    private memberDto(
        row: SalesSliceSetMember,
        names: ReadonlyMap<string, string>,
    ): SliceMemberDto {
        return {
            id: String(row.id),
            setId: String(row.setId),
            subjectId: row.subjectId,
            subjectName: names.get(row.subjectId) ?? null,
            validFrom: asDate(row.validFrom),
            validTo: row.validTo === null ? null : asDate(row.validTo),
        };
    }
}
