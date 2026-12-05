import type { SelectQueryBuilder } from 'typeorm';

import { DEFAULT_CREDIT_WARNING_PERCENT } from './credit-warning';
import { Counterparty } from './entities/counterparty.entity';

// Quoted column names: TypeORM's alias replacement silently skips c.creditBalance::float (42703 in Postgres).
const NEARLY_USED = `c."creditLimit" > 0 AND c."creditBalance"::float / c."creditLimit" >=
    COALESCE((SELECT "customFieldsCreditwarningpercent" FROM global_settings ORDER BY id LIMIT 1),
        ${DEFAULT_CREDIT_WARNING_PERCENT}) / 100.0`;

export async function summarizeCounterparties(qb: SelectQueryBuilder<Counterparty>): Promise<{
    totalCount: number;
    activeCount: number;
    totalCreditBalance: number;
    highUsageCount: number;
}> {
    // Aggregate-only query, no GROUP BY — baseVisibleQb's ORDER BY shortName would be invalid
    // here (Postgres requires an ORDER BY column to be aggregated or grouped), so clear it.
    const raw = await qb
        .orderBy()
        .select('COUNT(*)', 'totalCount')
        .addSelect('COUNT(*) FILTER (WHERE c.isActive)', 'activeCount')
        .addSelect('COALESCE(SUM(c.creditBalance), 0)', 'totalCreditBalance')
        .addSelect(`COUNT(*) FILTER (WHERE ${NEARLY_USED})`, 'highUsageCount')
        .getRawOne<{
            totalCount: string;
            activeCount: string;
            totalCreditBalance: string;
            highUsageCount: string;
        }>();
    return {
        totalCount: Number(raw?.totalCount ?? 0),
        activeCount: Number(raw?.activeCount ?? 0),
        totalCreditBalance: Number(raw?.totalCreditBalance ?? 0),
        highUsageCount: Number(raw?.highUsageCount ?? 0),
    };
}

export function selectHighUsage(
    qb: SelectQueryBuilder<Counterparty>,
    limit: number,
): Promise<Counterparty[]> {
    return qb
        .orderBy()
        .andWhere(NEARLY_USED)
        .orderBy('c."creditBalance"::float / c."creditLimit"', 'DESC')
        .take(limit)
        .getMany();
}
