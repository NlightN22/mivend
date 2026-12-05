import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import type { PlanCoveragePage } from './plan-coverage.types';

const TOTAL = 'pcTotal';

export async function countRows(qb: SelectQueryBuilder<ObjectLiteral>): Promise<number> {
    const row = await qb
        .clone()
        .select('count(*)::int', 'total')
        .orderBy()
        .getRawOne<{ total: number }>();
    return row?.total ?? 0;
}

// The coverage CTEs are costly, so the total rides on the page query; only a page past the end counts apart.
export async function pageWithTotal<T>(
    qb: SelectQueryBuilder<ObjectLiteral>,
    skip: number,
    take: number,
): Promise<PlanCoveragePage<T>> {
    const rows = await qb
        .clone()
        .addSelect('count(*) OVER()::int', TOTAL)
        .offset(skip)
        .limit(take)
        .getRawMany<Record<string, unknown>>();
    if (rows.length === 0) {
        return { items: [], totalItems: skip > 0 ? await countRows(qb) : 0 };
    }
    return {
        totalItems: Number(rows[0][TOTAL]),
        items: rows.map(({ [TOTAL]: _total, ...row }) => row as T),
    };
}
