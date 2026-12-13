import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { PartnerTerritoryConflictDto } from './partner-territory-types';

// Counterparties whose open primary territory differs from the partner member of the same channel: they change territory at the read switch.
const CONFLICTS = `SELECT "partnerId", "channelId", "memberTerritoryId",
        json_agg(json_build_object('id', "territoryId", 'count', n) ORDER BY "territoryId") AS losing,
        sum(n)::int AS "counterpartyCount"
    FROM (
        SELECT pc."partnerId", pm."channelId", pm."territoryId" AS "memberTerritoryId", m."territoryId",
            count(DISTINCT pc."counterpartyId")::int AS n
        FROM partner_territory_member pm
        JOIN partner p ON p.id = pm."partnerId" AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
        JOIN partner_counterparty pc ON pc."partnerId" = pm."partnerId"
            AND pc."validFrom" <= $1::date AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
        JOIN territory_member m ON m."counterpartyId" = pc."counterpartyId" AND m."validTo" IS NULL
            AND m.kind = 'primary' AND m."channelId" = pm."channelId" AND m."territoryId" <> pm."territoryId"
        WHERE pm."validTo" IS NULL AND pm.kind = 'primary'
        GROUP BY pc."partnerId", pm."channelId", pm."territoryId", m."territoryId"
    ) x GROUP BY "partnerId", "channelId", "memberTerritoryId"`;

export const CONFLICT_COUNT_SQL = `SELECT count(*)::int AS n FROM (${CONFLICTS}) c`;
export const CONFLICT_PAGE_SQL = `${CONFLICTS} ORDER BY "partnerId", "channelId" LIMIT $2 OFFSET $3`;

export interface ConflictRow {
    partnerId: number;
    channelId: number;
    memberTerritoryId: number;
    losing: Array<{ id: number; count: number }>;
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
        [rows.flatMap(row => [row.memberTerritoryId, ...row.losing.map(l => l.id)].map(Number))],
    );
    const named = (id: number): { id: string; name: string } => ({
        id: String(id),
        name: territories.find(t => Number(t.id) === Number(id))?.name ?? '',
    });
    return rows.map(row => {
        const partner = partners.find(p => Number(p.id) === Number(row.partnerId));
        const channel = channels.find(c => Number(c.id) === Number(row.channelId));
        return {
            partnerId: String(row.partnerId),
            partnerNumber: partner?.number ?? '',
            partnerName: partner?.name ?? '',
            channelId: String(row.channelId),
            channelName: channel?.name ?? '',
            memberTerritory: named(row.memberTerritoryId),
            territories: row.losing.map(l => ({
                ...named(l.id),
                counterpartyCount: Number(l.count),
            })),
            counterpartyCount: Number(row.counterpartyCount),
        };
    });
}
