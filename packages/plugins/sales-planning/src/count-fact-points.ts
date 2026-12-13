import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { TradingPoint } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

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

// The same base for frozen partners: their counterparties linked today (a plan card shows the base of now).
export async function partnerPointBase(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partners: readonly string[],
): Promise<number> {
    if (partners.length === 0) return 0;
    const rows = await ctxQuery<Array<{ units: string }>>(
        connection,
        ctx,
        `SELECT (SELECT count(*) FROM "trading_point" tp
                   JOIN "partner_counterparty" pc ON pc."counterpartyId" = tp."counterpartyId" AND pc."validTo" IS NULL
                   JOIN "partner" p ON p."id" = pc."partnerId"
                  WHERE p."uuid" = ANY($1::uuid[]) AND tp."isActive" = true)
              + (SELECT count(*) FROM "partner_counterparty" pc JOIN "partner" p ON p."id" = pc."partnerId"
                  WHERE p."uuid" = ANY($1::uuid[]) AND pc."validTo" IS NULL) AS "units"`,
        [[...partners]],
    );
    return Number(rows[0]?.units ?? 0);
}
