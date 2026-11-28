import { Injectable } from '@nestjs/common';
import { PaginatedList, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    applyMemberFilter,
    applySuggest,
    clampSuggestLimit,
    ctxQueryBounded,
    dedupeSuggestions,
    findBounded,
    getPageAndCount,
    SUGGEST_MAX_PREFIX,
} from 'shared';
import { UserInputError } from '@vendure/core';

import { ConsistencyReport } from './consistency-report.entity';
import { ConsistencySourceState } from './consistency-source-state.entity';
import type { ConsistencyIgnoredEntityType, ConsistencySummary } from './consistency-types';

export interface ConsistencyReportListOptions {
    take?: number;
    skip?: number;
    sources?: string[];
    excludeSources?: string[];
    status?: 'open' | 'resolved';
    types?: string[];
    excludeTypes?: string[];
    severities?: string[];
    excludeSeverities?: string[];
    entityTypes?: string[];
    excludeEntityTypes?: string[];
}

export interface ConsistencySourceView extends ConsistencySourceState {
    localOpenByType: Record<string, number>;
    localOpenBySeverity: Record<string, number>;
    coveredEntityTypes: string[];
    ignoredEntityTypes: ConsistencyIgnoredEntityType[];
}

const MAX_TAKE = 100;
const MEMBER_FILTERS = [
    ['source', 'sources', 'excludeSources'],
    ['type', 'types', 'excludeTypes'],
    ['severity', 'severities', 'excludeSeverities'],
    ['entityType', 'entityTypes', 'excludeEntityTypes'],
] as const;
const SUGGEST_FIELDS = ['source', 'type', 'entityType'];

@Injectable()
export class ConsistencyReportService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: ConsistencyReportListOptions = {},
    ): Promise<PaginatedList<ConsistencyReport>> {
        const qb = this.connection
            .getRepository(ctx, ConsistencyReport)
            .createQueryBuilder('report')
            .orderBy('report.lastDetectedAt', 'DESC')
            .addOrderBy('report.id', 'DESC');
        if (options.status) qb.andWhere('report.status = :status', { status: options.status });
        for (const [column, include, exclude] of MEMBER_FILTERS) {
            applyMemberFilter(qb, `report.${column}`, column, {
                in: options[include],
                notIn: options[exclude],
            });
        }
        return getPageAndCount(qb, Math.min(options.take ?? 20, MAX_TAKE), options.skip ?? 0);
    }

    async suggest(
        ctx: RequestContext,
        field: string,
        prefix: string,
        limit?: number | null,
    ): Promise<string[]> {
        if (!SUGGEST_FIELDS.includes(field))
            throw new UserInputError(`No suggestions for "${field}"`);
        const take = clampSuggestLimit(limit);
        const qb = this.connection
            .getRepository(ctx, ConsistencyReport)
            .createQueryBuilder('report');
        const text = prefix.trim();
        if (text.length > SUGGEST_MAX_PREFIX) throw new UserInputError('Invalid suggestion prefix');
        applySuggest(qb, { valueSql: `report.${field}`, distinct: true }, text);
        const rows = await qb.limit(take).getRawMany<{ value: string | null }>();
        return dedupeSuggestions(rows, take);
    }

    async sources(ctx: RequestContext): Promise<ConsistencySourceView[]> {
        const states = await findBounded(
            this.connection.getRepository(ctx, ConsistencySourceState),
            {
                order: { source: 'ASC' },
            },
        );
        const counts = await ctxQueryBounded<{
            source: string;
            type: string;
            severity: string;
            n: number;
        }>(
            this.connection,
            ctx,
            `SELECT source, type, severity, count(*)::int AS n FROM consistency_report
              WHERE status = 'open' GROUP BY source, type, severity`,
        );
        return states.map(state => {
            const view = state as ConsistencySourceView;
            const summary = state.summary as Partial<ConsistencySummary> | null;
            view.coveredEntityTypes = summary?.coveredEntityTypes ?? [];
            view.ignoredEntityTypes = summary?.ignoredEntityTypes ?? [];
            view.localOpenByType = {};
            view.localOpenBySeverity = {};
            for (const row of counts.filter(c => c.source === state.source)) {
                view.localOpenByType[row.type] = (view.localOpenByType[row.type] ?? 0) + row.n;
                view.localOpenBySeverity[row.severity] =
                    (view.localOpenBySeverity[row.severity] ?? 0) + row.n;
            }
            return view;
        });
    }
}
