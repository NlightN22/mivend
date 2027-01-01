import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type {
    CounterpartyFact,
    OpenPrimary,
    PartnerCase,
    Segment,
} from './primary-resolution-rules';

const PRIMARY_ROW_CEILING = 20_000;
const COUNTERPARTY_ROW_CEILING = 200_000;
const ID_CHUNK = 1_000;

export interface SegmentNames {
    b2b: string;
    b2c: string;
}

export const DEFAULT_SEGMENT_NAMES: SegmentNames = { b2b: 'B2B', b2c: 'B2C' };

export interface OpenPrimaryCounts {
    partnersWithTwoOpenPrimaries: number;
    openPrimaryRows: number;
}

// The audit query: after the run both numbers of the first column must be zero.
export const DUAL_PRIMARY_COUNT_SQL = `SELECT
    (SELECT count(*)::int FROM (SELECT 1 FROM "partner_territory_member"
        WHERE "validTo" IS NULL AND "kind" = 'primary' GROUP BY "partnerId" HAVING count(*) > 1) d) AS "partners",
    (SELECT count(*)::int FROM "partner_territory_member" WHERE "validTo" IS NULL AND "kind" = 'primary') AS "rows"`;

export async function countOpenPrimaries(
    connection: Pick<TransactionalConnection, 'getRepository'>,
    ctx: RequestContext,
): Promise<OpenPrimaryCounts> {
    const [row] = await ctxQueryBounded<{ partners: number; rows: number }>(
        connection,
        ctx,
        DUAL_PRIMARY_COUNT_SQL,
        [],
        1,
    );
    return { partnersWithTwoOpenPrimaries: row.partners, openPrimaryRows: row.rows };
}

interface PrimaryRow {
    memberId: number;
    partnerId: number;
    territoryId: number;
    validFrom: string;
    channel: string;
    assigneeId: string | null;
}

interface OwnerRow {
    partnerId: number;
    administratorId: string | null;
}

interface CounterpartyRow extends CounterpartyFact {
    partnerId: number;
}

const chunks = <T>(items: T[]): T[][] =>
    Array.from({ length: Math.ceil(items.length / ID_CHUNK) }, (_, i) =>
        items.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK),
    );

// Every partner holding more than one open primary membership, with what the four rules read.
export async function loadCases(
    connection: Pick<TransactionalConnection, 'getRepository'>,
    ctx: RequestContext,
    day: string,
    names: SegmentNames,
): Promise<PartnerCase[]> {
    const primaries = await ctxQueryBounded<PrimaryRow>(
        connection,
        ctx,
        `SELECT m."id" AS "memberId", m."partnerId", m."territoryId", m."validFrom"::text AS "validFrom",
                lower(ch."name") AS "channel",
                (SELECT ta."administratorId" FROM "territory_assignee" ta
                  WHERE ta."territoryId" = m."territoryId" AND ta."validFrom" <= $1::date
                    AND (ta."validTo" IS NULL OR ta."validTo" > $1::date) LIMIT 1) AS "assigneeId"
           FROM "partner_territory_member" m JOIN "sales_channel" ch ON ch."id" = m."channelId"
          WHERE m."validTo" IS NULL AND m."kind" = 'primary' AND m."partnerId" IN
                (SELECT "partnerId" FROM "partner_territory_member"
                  WHERE "validTo" IS NULL AND "kind" = 'primary' GROUP BY "partnerId" HAVING count(*) > 1)
          ORDER BY m."partnerId", m."id"`,
        [day],
        PRIMARY_ROW_CEILING,
    );
    const partnerIds = [...new Set(primaries.map(p => p.partnerId))];
    const owners = new Map<number, string | null>();
    const counterparties = new Map<number, CounterpartyFact[]>();
    for (const ids of chunks(partnerIds)) {
        const ownerRows = await ctxQueryBounded<OwnerRow>(
            connection,
            ctx,
            `SELECT oa."partnerId", sp."administratorId" FROM "partner_owner_assignment" oa
               JOIN "staff_position" sp ON sp."id" = oa."positionId"
              WHERE oa."partnerId" = ANY($1::int[]) AND oa."validFrom" <= $2::date
                AND (oa."validTo" IS NULL OR oa."validTo" > $2::date)`,
            [ids, day],
            ID_CHUNK,
        );
        for (const row of ownerRows) owners.set(row.partnerId, row.administratorId);
        const rows = await ctxQueryBounded<CounterpartyRow>(
            connection,
            ctx,
            `SELECT pc."partnerId", c."uuid"::text AS "uuid", c."erpId",
                    COALESCE(c."assignedManagerId", (SELECT a."id"::text FROM "administrator" a
                      WHERE a."customFieldsErpid" = c."managerErpId" AND a."deletedAt" IS NULL
                      ORDER BY a."id" LIMIT 1)) AS "managerAdminId",
                    COALESCE(g."name", c."erpGroupLabel") AS "groupName"
               FROM "partner_counterparty" pc JOIN "counterparty" c ON c."id" = pc."counterpartyId"
               LEFT JOIN "counterparty_group_erp" g ON g."erpId" = c."erpGroupLabel"
              WHERE pc."partnerId" = ANY($1::int[]) AND pc."validFrom" <= $2::date
                AND (pc."validTo" IS NULL OR pc."validTo" > $2::date) AND c."isActive" = true
              ORDER BY pc."partnerId", c."uuid"`,
            [ids, day],
            COUNTERPARTY_ROW_CEILING,
        );
        for (const { partnerId, ...fact } of rows) {
            counterparties.set(partnerId, [...(counterparties.get(partnerId) ?? []), fact]);
        }
    }
    const segmentOf = (channel: string): Segment | null =>
        channel === names.b2b.toLowerCase()
            ? 'b2b'
            : channel === names.b2c.toLowerCase()
              ? 'b2c'
              : null;
    return partnerIds.map(partnerId => ({
        partnerId,
        primaries: primaries
            .filter(p => p.partnerId === partnerId)
            .map(
                (p): OpenPrimary => ({
                    memberId: p.memberId,
                    territoryId: p.territoryId,
                    validFrom: p.validFrom,
                    segment: segmentOf(p.channel),
                    assigneeId: p.assigneeId,
                }),
            ),
        ownerAdminId: owners.get(partnerId) ?? null,
        counterparties: counterparties.get(partnerId) ?? [],
    }));
}
