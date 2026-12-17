import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { getManyBounded } from 'shared';
import { In } from 'typeorm';

import { CompanyDirectoryService } from './company-directory.service';
import { DistributionDirectoryService } from './distribution-directory.service';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
import type { PlanLineKind } from './types';

const NAME_CHUNK = 1_000;

const chunks = <T>(items: readonly T[]): T[][] => {
    const parts: T[][] = [];
    for (let i = 0; i < items.length; i += NAME_CHUNK) parts.push(items.slice(i, i + NAME_CHUNK));
    return parts;
};

export interface SubjectRef {
    kind: PlanLineKind;
    subjectId: string;
}

// Display names for the ids a plan carries; a partner outside the caller's partner scope stays unnamed.
@Injectable()
export class SalesPlanNamesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: SalesPlanPartnerAccessService,
        private readonly companies: CompanyDirectoryService,
        private readonly distribution?: DistributionDirectoryService,
    ) {}

    async departments(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        for (const part of chunks([...new Set(erpIds)])) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Department)
                    .createQueryBuilder('d')
                    .where('d.erpId IN (:...part)', { part }),
                NAME_CHUNK,
            );
            for (const row of rows) result.set(row.erpId, row.name);
        }
        return result;
    }

    async administratorsById(
        ctx: RequestContext,
        ids: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        const unique = [...new Set(ids)];
        for (const part of chunks(unique)) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Administrator)
                    .createQueryBuilder('a')
                    .where({ id: In(part) }),
                NAME_CHUNK,
            );
            for (const row of rows) result.set(String(row.id), fullName(row));
        }
        return result;
    }

    async subjects(ctx: RequestContext, refs: readonly SubjectRef[]): Promise<Map<string, string>> {
        const by = (kind: PlanLineKind): string[] =>
            refs.filter(ref => ref.kind === kind).map(ref => ref.subjectId);
        const names = new Map<string, string>();
        const put = (kind: PlanLineKind, id: string, name: string | null | undefined): void => {
            if (name) names.set(subjectKey(kind, id), name);
        };
        const companyIds = by('company');
        if (companyIds.length > 0) {
            for (const [id, name] of await this.companies.names(ctx, companyIds)) {
                put('company', id, name);
            }
        }
        for (const [id, name] of await this.departments(ctx, by('department'))) {
            put('department', id, name);
        }
        const people = await this.managers(ctx, [...by('head'), ...by('manager')]);
        for (const [id, name] of people) {
            put('head', id, name);
            put('manager', id, name);
        }
        for (const [id, name] of await this.partners.names(ctx, by('partner')))
            put('partner', id, name);
        const distributionIds = by('distribution');
        if (this.distribution && distributionIds.length > 0) {
            for (const [id, name] of await this.distribution.names(ctx, distributionIds)) {
                put('distribution', id, name);
            }
        }
        return names;
    }

    private async managers(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        for (const part of chunks([...new Set(erpIds)])) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Administrator)
                    .createQueryBuilder('a')
                    .where('a.customFields.erpId IN (:...part)', { part }),
                NAME_CHUNK,
            );
            for (const row of rows) {
                const erpId = (row.customFields as { erpId?: string | null }).erpId;
                if (erpId) result.set(erpId, fullName(row));
            }
        }
        return result;
    }
}

export const subjectKey = (kind: PlanLineKind, id: string): string => `${kind}:${id}`;

const fullName = (admin: Administrator): string =>
    [admin.firstName, admin.lastName].filter(Boolean).join(' ');
