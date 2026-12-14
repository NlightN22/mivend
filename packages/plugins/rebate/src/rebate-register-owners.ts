import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, partnerOwnerSql } from 'shared';

import type { RegisterOwner } from './rebate-register-item';

// One read for the whole page: the derived account owner of each partner and that person's name.
export async function registerOwners(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuids: string[],
): Promise<Map<string, RegisterOwner>> {
    if (partnerUuids.length === 0) return new Map();
    const rows = await ctxQuery<Array<RegisterOwner & { partnerUuid: string }>>(
        connection,
        ctx,
        `SELECT "own"."partnerUuid", "own"."responsibleId"::text AS "responsibleId",
                NULLIF(trim(concat("ad"."firstName", ' ', "ad"."lastName")), '') AS "responsibleName"
           FROM (SELECT "p"."uuid" AS "partnerUuid", ${partnerOwnerSql('"p"."id"')} AS "responsibleId"
                   FROM partner "p" WHERE "p"."uuid" = ANY($1::uuid[])) "own"
           LEFT JOIN administrator "ad" ON "ad"."id"::text = "own"."responsibleId"::text
          LIMIT $2`,
        [partnerUuids, partnerUuids.length],
    );
    return new Map(rows.map(({ partnerUuid, ...owner }) => [partnerUuid, owner]));
}
