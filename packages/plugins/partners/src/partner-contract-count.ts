import { Contract, type Counterparty } from '@mivend/plugin-counterparty';
import { getRawManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

const ACTIVE_CONTRACT = '"k"."counterpartyId" = CAST("c"."id" AS text) AND "k"."isActive" = true';

// `visibleLinks` is the caller's visible open links of one partner; hidden counterparties never reach a count.
export async function activeContractCounts(
    visibleLinks: () => SelectQueryBuilder<Counterparty>,
    counterpartyIds: readonly number[],
    pageCeiling: number,
): Promise<{ byCounterparty: Map<number, number>; total: number }> {
    const byCounterparty = new Map<number, number>();
    if (counterpartyIds.length) {
        const rows = await getRawManyBounded<{ counterpartyId: number; total: string }>(
            visibleLinks()
                .innerJoin(Contract, 'k', ACTIVE_CONTRACT)
                .andWhere('"c"."id" IN (:...contractCpIds)', { contractCpIds: counterpartyIds })
                .select('"c"."id"', 'counterpartyId')
                .addSelect('count(*)', 'total')
                .groupBy('"c"."id"')
                .orderBy(),
            pageCeiling,
        );
        for (const row of rows) byCounterparty.set(Number(row.counterpartyId), Number(row.total));
    }
    const [sum] = await getRawManyBounded<{ total: string }>(
        visibleLinks()
            .innerJoin(Contract, 'k', ACTIVE_CONTRACT)
            .select('count(*)', 'total')
            .orderBy(),
        1,
    );
    return { byCounterparty, total: Number(sum?.total ?? 0) };
}
