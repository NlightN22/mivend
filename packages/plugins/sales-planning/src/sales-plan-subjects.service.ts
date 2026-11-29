import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

import type { PlanLineKind } from './types';

const MAX_TAKE = 20;
// The page is cut inside the SQL; the helper's ceiling only guards the helper itself.
const PAGE_CEILING = 100;

export interface SubjectOption {
    subjectId: string;
    name: string;
}

const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// Picker values for customer and brand lines: exactly the ids a plan line stores, inside the caller's counterparty scope.
@Injectable()
export class SalesPlanSubjectsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    async options(
        ctx: RequestContext,
        kind: PlanLineKind,
        search: string | null | undefined,
        take: number | null | undefined,
    ): Promise<SubjectOption[]> {
        const limit = Math.min(Math.max(Math.trunc(take ?? MAX_TAKE), 1), MAX_TAKE);
        const term = search?.trim() ?? '';
        if (kind === 'customer') return this.customers(ctx, term, limit);
        if (kind === 'brand') return this.brands(ctx, term, limit);
        throw new UserInputError('Only customers and brands have a picker');
    }

    private async customers(
        ctx: RequestContext,
        term: string,
        limit: number,
    ): Promise<SubjectOption[]> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}))
            .andWhere("c.erpId <> ''")
            .orderBy('c.shortName', 'ASC');
        if (term)
            qb.andWhere("c.shortName ILIKE :planSubjectTerm ESCAPE '\\'", {
                planSubjectTerm: likeTerm(term),
            });
        const rows = await qb.take(limit).getMany();
        return rows.map(row => ({ subjectId: row.erpId, name: row.shortName }));
    }

    private async brands(
        ctx: RequestContext,
        term: string,
        limit: number,
    ): Promise<SubjectOption[]> {
        const rows = await ctxQueryBounded<{ externalId: string; name: string }>(
            this.connection,
            ctx,
            `SELECT "externalId", "name" FROM (
                SELECT "externalId", "name" FROM "manufacturer"
                 WHERE "isActive" AND "name" IS NOT NULL AND "name" ILIKE $1 ESCAPE '\\'
                 ORDER BY "name" ASC LIMIT $2) AS page
              ORDER BY "name" ASC`,
            [likeTerm(term), limit],
            PAGE_CEILING,
        );
        return rows.map(row => ({ subjectId: row.externalId, name: row.name }));
    }
}
