import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { TradingPoint } from '@mivend/plugin-counterparty';

// Units the fact can count: the active points now (not at plan freeze) plus one unit per member for its address-less lines.
export async function deliveryPointBase(
    connection: TransactionalConnection,
    ctx: RequestContext,
    members: readonly string[],
): Promise<number> {
    if (members.length === 0) return 0;
    const row = await connection
        .getRepository(ctx, TradingPoint)
        .createQueryBuilder('tp')
        .innerJoin('tp.counterparty', 'c')
        .select('COUNT(*)', 'points')
        .where('c.erpId = ANY(:members)', { members })
        .andWhere('tp.isActive = true')
        .getRawOne<{ points: string }>();
    return Number(row?.points ?? 0) + members.length;
}
