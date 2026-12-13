import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, derivedMembershipSql } from 'shared';

import type { PartnerMemberCounterpartyDto } from './partner-territory-types';

export const COUNTERPARTIES_PER_MEMBER = 20;

export interface BehindWhen {
    mode: 'on' | 'notEnded' | 'any';
    day: string;
}

interface BehindRow {
    memberId: number;
    id: number;
    erpId: string;
    name: string;
    inn: string | null;
    total: string;
}

const CONDITION: Record<BehindWhen['mode'], string> = {
    on: 'AND x."validFrom" <= $2::date AND (x."validTo" IS NULL OR x."validTo" > $2::date)',
    notEnded: 'AND (x."validTo" IS NULL OR x."validTo" > $2::date)',
    any: '',
};

// Counterparties linked to the partner of each member during the member's period: the count and the first few by name.
export async function counterpartiesBehind(
    connection: TransactionalConnection,
    ctx: RequestContext,
    memberIds: number[],
    when: BehindWhen,
): Promise<Map<string, { count: number; items: PartnerMemberCounterpartyDto[] }>> {
    const result = new Map<string, { count: number; items: PartnerMemberCounterpartyDto[] }>();
    if (memberIds.length === 0) return result;
    const rows = await ctxQueryBounded<BehindRow>(
        connection,
        ctx,
        `WITH d AS (
            SELECT DISTINCT ON (x."memberId", x."counterpartyId") x."memberId", x."counterpartyId"
            FROM (${derivedMembershipSql()}) x
            WHERE x."memberId" = ANY($1::int[]) ${CONDITION[when.mode]}
            ORDER BY x."memberId", x."counterpartyId"
        ), r AS (
            SELECT d."memberId", c.id, c."erpId", c."shortName" AS name, c.inn,
                   COUNT(*) OVER (PARTITION BY d."memberId") AS total,
                   ROW_NUMBER() OVER (PARTITION BY d."memberId" ORDER BY c."shortName", c.id) AS rn
            FROM d JOIN counterparty c ON c.id = d."counterpartyId"
        )
        SELECT "memberId", id, "erpId", name, inn, total FROM r WHERE rn <= ${COUNTERPARTIES_PER_MEMBER}
        ORDER BY "memberId", name, id`,
        when.mode === 'any' ? [memberIds] : [memberIds, when.day],
        memberIds.length * COUNTERPARTIES_PER_MEMBER,
    );
    for (const row of rows) {
        const key = String(row.memberId);
        const entry = result.get(key) ?? { count: Number(row.total), items: [] };
        entry.items.push({ id: String(row.id), erpId: row.erpId, name: row.name, inn: row.inn });
        result.set(key, entry);
    }
    return result;
}
