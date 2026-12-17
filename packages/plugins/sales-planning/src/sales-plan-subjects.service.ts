import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { Partner, PartnerScopeService } from '@mivend/plugin-partners';
import { partnerOwnerSql } from 'shared';

import { CompanyDirectoryService } from './company-directory.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';
import type { PlanLineKind } from './types';

const MAX_TAKE = 20;

export interface SubjectOption {
    subjectId: string;
    name: string;
}

const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// Picker values for partner lines: exactly the ids a plan line stores, inside the caller's partner scope.
@Injectable()
export class SalesPlanSubjectsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly planScopes: SalesPlanScopeService,
        private readonly companies: CompanyDirectoryService,
    ) {}

    async options(
        ctx: RequestContext,
        kind: PlanLineKind,
        search: string | null | undefined,
        take: number | null | undefined,
    ): Promise<SubjectOption[]> {
        const limit = Math.min(Math.max(Math.trunc(take ?? MAX_TAKE), 1), MAX_TAKE);
        const term = search?.trim() ?? '';
        if (kind === 'partner') return this.partners(ctx, term, limit);
        if (kind === 'company') {
            // Company plans are company-wide: nobody below the company-wide scope picks a company.
            return (await this.planScopes.resolve(ctx)).kind === 'all'
                ? this.companies.options(ctx, term, limit)
                : [];
        }
        throw new UserInputError('Only partners and companies have a picker');
    }

    private async partners(
        ctx: RequestContext,
        term: string,
        limit: number,
    ): Promise<SubjectOption[]> {
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && scope.administratorIds.length === 0) return [];
        const qb = this.connection
            .getRepository(ctx, Partner)
            .createQueryBuilder('p')
            .where('p.retiredIntoPartnerId IS NULL')
            .andWhere("p.status = 'active'")
            .orderBy('p.name', 'ASC');
        if (!scope.all) {
            qb.andWhere(`${partnerOwnerSql('"p"."id"')} IN (:...scopeIds)`, {
                scopeIds: scope.administratorIds,
            });
        }
        if (term) {
            qb.andWhere(
                "(p.name ILIKE :planSubjectTerm ESCAPE '\\' OR p.number ILIKE :planSubjectTerm ESCAPE '\\')",
                {
                    planSubjectTerm: likeTerm(term),
                },
            );
        }
        const rows = await qb.take(limit).getMany();
        return rows.map(row => ({ subjectId: row.uuid, name: row.name }));
    }
}
