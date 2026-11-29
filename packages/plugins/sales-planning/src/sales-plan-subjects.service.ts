import { Injectable } from '@nestjs/common';
import { RequestContext, UserInputError } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';

import type { PlanLineKind } from './types';

const MAX_TAKE = 20;

export interface SubjectOption {
    subjectId: string;
    name: string;
}

const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// Picker values for customer lines: exactly the ids a plan line stores, inside the caller's counterparty scope.
@Injectable()
export class SalesPlanSubjectsService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async options(
        ctx: RequestContext,
        kind: PlanLineKind,
        search: string | null | undefined,
        take: number | null | undefined,
    ): Promise<SubjectOption[]> {
        const limit = Math.min(Math.max(Math.trunc(take ?? MAX_TAKE), 1), MAX_TAKE);
        const term = search?.trim() ?? '';
        if (kind === 'customer') return this.customers(ctx, term, limit);
        throw new UserInputError('Only customers have a picker');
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
}
