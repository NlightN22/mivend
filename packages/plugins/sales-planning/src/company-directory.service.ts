import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { ALL_COMPANIES } from './company-plan-rules';

const MAX_TAKE = 20;
const NAME_CEILING = 5_000;

export interface CompanyOption {
    subjectId: string;
    name: string;
}

const likeTerm = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// Companies are the organization master (its ERP id is the line subject); read directly, as the slice sets do.
@Injectable()
export class CompanyDirectoryService {
    constructor(private readonly connection: TransactionalConnection) {}

    async options(
        ctx: RequestContext,
        search: string | null | undefined,
        take: number | null | undefined,
    ): Promise<CompanyOption[]> {
        const limit = Math.min(Math.max(Math.trunc(take ?? MAX_TAKE), 1), MAX_TAKE);
        const term = search?.trim() ?? '';
        const rows = await ctxQuery<Array<{ erpId: string; legalName: string }>>(
            this.connection,
            ctx,
            `SELECT "erpId", "legalName" FROM "organization_requisites"
              WHERE "isActive" AND ($1 = '' OR "legalName" ILIKE $2 ESCAPE '\\')
              ORDER BY "legalName" ASC, "erpId" ASC LIMIT $3`,
            [term, likeTerm(term), limit],
        );
        return rows.map(row => ({ subjectId: row.erpId, name: row.legalName }));
    }

    async names(ctx: RequestContext, erpIds: readonly string[]): Promise<Map<string, string>> {
        const ids = [...new Set(erpIds)];
        if (ids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ erpId: string; legalName: string }>(
            this.connection,
            ctx,
            `SELECT "erpId", "legalName" FROM "organization_requisites" WHERE "erpId" = ANY($1)`,
            [ids],
            NAME_CEILING,
        );
        return new Map(rows.map(row => [row.erpId, row.legalName]));
    }

    // A company line names an existing, active organization; anything else is a typo or a retired company.
    async assertActive(ctx: RequestContext, erpIds: readonly string[]): Promise<void> {
        const ids = [...new Set(erpIds)].filter(id => id !== ALL_COMPANIES);
        if (ids.length === 0) return;
        const rows = await ctxQueryBounded<{ erpId: string }>(
            this.connection,
            ctx,
            `SELECT "erpId" FROM "organization_requisites" WHERE "erpId" = ANY($1) AND "isActive"`,
            [ids],
            NAME_CEILING,
        );
        const found = new Set(rows.map(row => row.erpId));
        const missing = ids.filter(id => !found.has(id));
        if (missing.length > 0) {
            throw new UserInputError(`Unknown or inactive company ${missing.join(', ')}`);
        }
    }
}
