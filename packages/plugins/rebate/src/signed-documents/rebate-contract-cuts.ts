import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { MAX_COVERED_CONTRACTS } from './rebate-covered-contracts';

// Not terminated, finished or past its own term on the day given by the SQL expression.
export const liveContractSql = (alias: string, day: string): string =>
    `(${alias}."isActive" AND ${alias}."finishedOn" IS NULL
        AND (${alias}."autoRenewal" OR ${alias}."validTo" IS NULL OR ${alias}."validTo" >= ${day}))`;

// The earliest end known for a covered contract that is no longer live, so a term passing later never moves it forward.
export const contractEndSql = (alias: string, covered: string, day: string): string =>
    `COALESCE(LEAST(${alias}."finishedOn", ${covered}."endedOn",
        CASE WHEN NOT ${alias}."autoRenewal" AND ${alias}."validTo" < ${day} THEN ${alias}."validTo" END), ${day})`;

// Records the day once and drops it when the contract is live again; run by the daily contract closer.
export async function recordContractEnds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    today: string,
): Promise<void> {
    await ctxQuery(
        connection,
        ctx,
        `UPDATE rebate_agreement_contract c
            SET "endedOn" = CASE WHEN ${liveContractSql('k', '$1::date')} THEN NULL ELSE $1::date END
           FROM contract k
          WHERE k.id = c."contractId" AND (c."endedOn" IS NULL) <> ${liveContractSql('k', '$1::date')}`,
        [today],
    );
}

// Per counterparty without a live covered contract, the last day its purchases count (docs/rebate.md).
export async function countedUntil(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
): Promise<Record<string, string>> {
    const rows = await ctxQueryBounded<{ id: string; until: string }>(
        connection,
        ctx,
        `SELECT k."counterpartyId" AS id, MAX(${contractEndSql('k', 'c', 'current_date')})::text AS until
           FROM rebate_agreement_contract c JOIN contract k ON k.id = c."contractId"
          WHERE c."agreementUuid" = $1
          GROUP BY k."counterpartyId" HAVING NOT bool_or(${liveContractSql('k', 'current_date')})`,
        [agreementUuid],
        MAX_COVERED_CONTRACTS,
    );
    return Object.fromEntries(rows.map(r => [r.id, r.until]));
}
