import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, clampTake } from 'shared';

import { todayIso } from './date-today';
import { PartnerStructureLog, STRUCTURE_OPERATIONS } from './entities/partner-structure-log.entity';
import { PartnerScopeService } from './partner-scope.service';
import type { PartnerStructureLogDto } from './types';

export interface StructureLogInput {
    operation: (typeof STRUCTURE_OPERATIONS)[number];
    reason: string;
    partnerIds: number[];
    counterpartyIds: number[];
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
                actorAdministratorId: await this.scopes.currentAdministratorId(ctx),
                effectiveDate: todayIso(),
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
        return { items: rows.map(row => ({ ...row, id: Number(row.id) })), totalItems };
    }
}
