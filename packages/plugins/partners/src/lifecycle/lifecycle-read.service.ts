import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { clampSkip, clampTake, ctxQueryBounded, getManyBounded, getRawManyBounded } from 'shared';

import { PartnerReadService } from '../partner-read.service';
import { PartnerScopeService } from '../partner-scope.service';
import { PartnerLifecycleMethod } from './entities/partner-lifecycle-method.entity';
import { PartnerLifecycleReason } from './entities/partner-lifecycle-reason.entity';
import { PartnerLifecycleState } from './entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from './entities/partner-lifecycle-transition.entity';

export const LIFECYCLE_STATES_MAX_IDS = 200;
const RECORDS_PER_PAGE_CEILING = 5_000;

export interface LifecycleStateDto {
    partnerId: number;
    state: string;
    since: string;
    methodVersion: number;
    computedAt: Date;
}

export interface LifecycleRecordDto {
    id: number;
    reasonCode: string;
    actionText: string | null;
    comment: string | null;
    followUpOn: string | null;
    followUpOutcome: string | null;
    authorName: string | null;
    createdAt: Date;
}

export interface LifecycleTransitionDto {
    id: number;
    fromState: string | null;
    toState: string;
    transitionDate: string;
    methodVersion: number;
    records: LifecycleRecordDto[];
}

// Reads only for partners inside the caller's partner scope; the facts behind a state stay on the server.
@Injectable()
export class LifecycleReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly scopes: PartnerScopeService,
    ) {}

    // Lifecycle facts cover every counterparty of a partner, so a linked caller gets none.
    private async wholeViewIds(ctx: RequestContext, ids: number[]): Promise<number[]> {
        if ((await this.scopes.resolve(ctx)).linked) return [];
        return this.partners.visibleIds(ctx, ids);
    }

    async states(ctx: RequestContext, partnerIds: readonly number[]): Promise<LifecycleStateDto[]> {
        if (partnerIds.length > LIFECYCLE_STATES_MAX_IDS) throw new UserInputError('Too many ids');
        const ids = [...new Set(partnerIds)];
        const visible = await this.wholeViewIds(ctx, ids);
        if (visible.length === 0) return [];
        const qb = this.connection
            .getRepository(ctx, PartnerLifecycleState)
            .createQueryBuilder('s')
            .innerJoin(PartnerLifecycleMethod, 'm', '"m"."id" = "s"."methodId"')
            .select([
                '"s"."partnerId" AS "partnerId"',
                '"s"."state" AS "state"',
                `to_char("s"."since", 'YYYY-MM-DD') AS "since"`,
                '"m"."version" AS "methodVersion"',
                '"s"."computedAt" AS "computedAt"',
            ])
            .where('"s"."partnerId" IN (:...visible)', { visible });
        const rows = await getRawManyBounded<LifecycleStateDto>(qb, LIFECYCLE_STATES_MAX_IDS);
        return rows.map(row => ({ ...row, partnerId: Number(row.partnerId) }));
    }

    async transitions(
        ctx: RequestContext,
        partnerId: number,
        options: { take?: number | null; skip?: number | null },
    ): Promise<{ items: LifecycleTransitionDto[]; totalItems: number }> {
        if ((await this.wholeViewIds(ctx, [partnerId])).length === 0)
            return { items: [], totalItems: 0 };
        const repo = this.connection.getRepository(ctx, PartnerLifecycleTransition);
        const where = { partnerId };
        const totalItems = await repo.count({ where });
        const take = clampTake(options.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await repo.find({
            where,
            order: { transitionDate: 'DESC', id: 'DESC' },
            skip: clampSkip(options.skip ?? undefined),
            take,
        });
        const methods = await this.versionsOf(
            ctx,
            rows.map(r => r.methodId),
        );
        const records = await this.recordsOf(
            ctx,
            rows.map(r => Number(r.id)),
        );
        return {
            totalItems,
            items: rows.map(row => ({
                id: Number(row.id),
                fromState: row.fromState,
                toState: row.toState,
                transitionDate: row.transitionDate,
                methodVersion: methods.get(row.methodId) ?? 0,
                records: records.get(Number(row.id)) ?? [],
            })),
        };
    }

    async reasons(ctx: RequestContext): Promise<Array<{ code: string; sortOrder: number }>> {
        const rows = await this.connection
            .getRepository(ctx, PartnerLifecycleReason)
            .find({ where: { isActive: true }, order: { sortOrder: 'ASC', id: 'ASC' }, take: 200 });
        return rows.map(r => ({ code: r.code, sortOrder: r.sortOrder }));
    }

    private async versionsOf(ctx: RequestContext, ids: number[]): Promise<Map<number, number>> {
        if (ids.length === 0) return new Map();
        const rows = await getManyBounded(
            this.connection
                .getRepository(ctx, PartnerLifecycleMethod)
                .createQueryBuilder('m')
                .where('"m"."id" IN (:...ids)', { ids }),
            ids.length,
        );
        return new Map(rows.map(r => [Number(r.id), r.version]));
    }

    private async recordsOf(
        ctx: RequestContext,
        transitionIds: number[],
    ): Promise<Map<number, LifecycleRecordDto[]>> {
        const out = new Map<number, LifecycleRecordDto[]>();
        if (transitionIds.length === 0) return out;
        const rows = await ctxQueryBounded<
            LifecycleRecordDto & { transitionId: number; followUpOn: string | null }
        >(
            this.connection,
            ctx,
            `SELECT r."id", r."transitionId", q."code" AS "reasonCode", r."actionText", r."comment",
                to_char(r."followUpOn", 'YYYY-MM-DD') AS "followUpOn", r."followUpOutcome",
                trim(concat(a."firstName", ' ', a."lastName")) AS "authorName", r."createdAt"
            FROM "partner_lifecycle_record" r
            JOIN "partner_lifecycle_reason" q ON q."id" = r."reasonId"
            LEFT JOIN "administrator" a ON a."id"::text = r."authorAdministratorId"
            WHERE r."transitionId" = ANY($1::int[])
            ORDER BY r."createdAt" DESC, r."id" DESC`,
            [transitionIds],
            RECORDS_PER_PAGE_CEILING,
        );
        for (const row of rows) {
            const list = out.get(Number(row.transitionId)) ?? [];
            list.push({ ...row, id: Number(row.id), authorName: row.authorName || null });
            out.set(Number(row.transitionId), list);
        }
        return out;
    }
}
