import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { PartnerTerritoryConflictDto } from './partner-territory-types';

const CONFLICTS = `SELECT pc."partnerId", m."channelId",
        array_agg(DISTINCT m."territoryId" ORDER BY m."territoryId") AS "territoryIds",
        count(DISTINCT pc."counterpartyId")::int AS "counterpartyCount"
    FROM partner_counterparty pc
    JOIN partner p ON p.id = pc."partnerId" AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
    JOIN territory_member m ON m."counterpartyId" = pc."counterpartyId" AND m."validTo" IS NULL AND m.kind = 'primary'
    WHERE pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
    GROUP BY pc."partnerId", m."channelId" HAVING count(DISTINCT m."territoryId") > 1`;

export const CONFLICT_COUNT_SQL = `SELECT count(*)::int AS n FROM (${CONFLICTS}) c`;
export const CONFLICT_PAGE_SQL = `${CONFLICTS} ORDER BY pc."partnerId", m."channelId" LIMIT $2 OFFSET $3`;

export interface ConflictRow {
    partnerId: number;
    channelId: number;
    territoryIds: number[];
    counterpartyCount: number;
}

export async function conflictDetails(
    connection: TransactionalConnection,
    ctx: RequestContext,
    rows: ConflictRow[],
): Promise<PartnerTerritoryConflictDto[]> {
    if (rows.length === 0) return [];
    const partners = await ctxQuery<Array<{ id: number; number: string; name: string }>>(
        connection,
        ctx,
        'SELECT id, number, name FROM partner WHERE id = ANY($1::int[])',
        [rows.map(row => Number(row.partnerId))],
    );
    const channels = await ctxQuery<Array<{ id: number; name: string }>>(
        connection,
        ctx,
        'SELECT id, name FROM sales_channel WHERE id = ANY($1::int[])',
        [rows.map(row => Number(row.channelId))],
    );
    const territories = await ctxQuery<Array<{ id: number; name: string }>>(
        connection,
        ctx,
        'SELECT id, name FROM territory WHERE id = ANY($1::int[])',
        [rows.flatMap(row => row.territoryIds.map(Number))],
    );
    return rows.map(row => {
        const partner = partners.find(p => Number(p.id) === Number(row.partnerId));
        const channel = channels.find(c => Number(c.id) === Number(row.channelId));
        return {
            partnerId: String(row.partnerId),
            partnerNumber: partner?.number ?? '',
            partnerName: partner?.name ?? '',
            channelId: String(row.channelId),
            channelName: channel?.name ?? '',
            territories: row.territoryIds.map(id => ({
                id: String(id),
                name: territories.find(t => Number(t.id) === Number(id))?.name ?? '',
            })),
            counterpartyCount: Number(row.counterpartyCount),
        };
    });
}
