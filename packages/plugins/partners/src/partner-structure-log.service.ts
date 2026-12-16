import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake, partnerOwnerSql } from 'shared';

import { todayIso } from './date-today';
import {
    PartnerStructureLog,
    STRUCTURE_OPERATIONS,
    type StructureLogDetails,
} from './entities/partner-structure-log.entity';
import { PartnerScopeService } from './partner-scope.service';
import { Partner } from './entities/partner.entity';
import type { PartnerStructureLogDto, PartnerStructureLogPartnerDto } from './types';

const NAMED_CEILING = 200;

export interface StructureLogInput {
    operation: (typeof STRUCTURE_OPERATIONS)[number];
    reason: string;
    partnerIds: number[];
    counterpartyIds: number[];
    details?: StructureLogDetails;
    effectiveDate?: string;
}

@Injectable()
export class PartnerStructureLogService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
    ) {}

    // Written on the caller's transaction so the audit row commits with the operation or not at all.
    async record(ctx: RequestContext, input: StructureLogInput): Promise<void> {
        await this.connection.getRepository(ctx, PartnerStructureLog).save(
            new PartnerStructureLog({
                ...input,
                details: input.details ?? null,
                actorAdministratorId: await this.scopes.currentAdministratorId(ctx),
                effectiveDate: input.effectiveDate ?? todayIso(),
            }),
        );
    }

    async list(
        ctx: RequestContext,
        partnerId: number,
        options: { take?: number | null; skip?: number | null },
    ): Promise<{ items: PartnerStructureLogDto[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, PartnerStructureLog)
            .createQueryBuilder('l')
            .where('"l"."partnerIds" @> ARRAY[:partnerId]::int[]', { partnerId });
        const totalItems = await qb.getCount();
        const take = clampTake(options.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        const rows = await qb
            .orderBy('"l"."id"', 'DESC')
            .offset(clampSkip(options.skip ?? undefined))
            .limit(take)
            .getMany();
        const named = await this.namedPartners(
            ctx,
            rows.flatMap(row => row.partnerIds),
        );
        return {
            items: rows.map(row => ({
                ...row,
                id: Number(row.id),
                partners: row.partnerIds.map(
                    id => named.get(id) ?? { id, number: null, name: null },
                ),
            })),
            totalItems,
        };
    }

    // Retired partners keep their own number and name; a partner outside the scope stays an id.
    private async namedPartners(
        ctx: RequestContext,
        ids: number[],
    ): Promise<Map<number, PartnerStructureLogPartnerDto>> {
        const unique = [...new Set(ids)].slice(0, NAMED_CEILING);
        if (!unique.length) return new Map();
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && !scope.administratorIds.length) return new Map();
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .select(['p.id', 'p.number', 'p.name'])
            .where('"p"."id" IN (:...unique)', { unique });
        if (!scope.all)
            qb.andWhere(`${partnerOwnerSql('"p"."id"')} IN (:...scopeIds)`, {
                scopeIds: scope.administratorIds,
            });
        const rows = await qb.limit(NAMED_CEILING).getMany();
        return new Map(
            rows.map(row => [
                Number(row.id),
                { id: Number(row.id), number: row.number, name: row.name },
            ]),
        );
    }
}
