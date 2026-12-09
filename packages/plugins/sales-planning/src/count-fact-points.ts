import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { TradingPoint } from '@mivend/plugin-counterparty';

// The delivery-point units behind members: the active points of each counterparty, a counterparty without any is one unit.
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
        .addSelect('COUNT(DISTINCT c.id)', 'withPoints')
        .where('c.erpId = ANY(:members)', { members })
        .andWhere('tp.isActive = true')
        .getRawOne<{ points: string; withPoints: string }>();
    return Number(row?.points ?? 0) + (members.length - Number(row?.withPoints ?? 0));
}
