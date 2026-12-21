import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { MAX_COVERED_CONTRACTS } from './rebate-covered-contracts';

// Not terminated, finished or past its own term on the day given by the SQL expression.
export const liveContractSql = (alias: string, day: string): string =>
    `(${alias}."isActive" AND ${alias}."finishedOn" IS NULL
        AND (${alias}."autoRenewal" OR ${alias}."validTo" IS NULL OR ${alias}."validTo" >= ${day}))`;

// The last day of a contract that is no longer live; a termination without a term is dated by its last change.
export const contractEndSql = (alias: string, day: string): string =>
    `COALESCE(${alias}."finishedOn",
        CASE WHEN NOT ${alias}."autoRenewal" AND ${alias}."validTo" < ${day} THEN ${alias}."validTo" END,
        ${alias}."updatedAt"::date)`;

// Per counterparty without a live covered contract, the last day its purchases count (docs/rebate.md).
export async function countedUntil(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
): Promise<Record<string, string>> {
    const rows = await ctxQueryBounded<{ id: string; until: string }>(
        connection,
        ctx,
        `SELECT k."counterpartyId" AS id, MAX(${contractEndSql('k', 'current_date')})::text AS until
           FROM rebate_agreement_contract c JOIN contract k ON k.id = c."contractId"
          WHERE c."agreementUuid" = $1
          GROUP BY k."counterpartyId" HAVING NOT bool_or(${liveContractSql('k', 'current_date')})`,
        [agreementUuid],
        MAX_COVERED_CONTRACTS,
    );
    return Object.fromEntries(rows.map(r => [r.id, r.until]));
}
