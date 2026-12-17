import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

export const REBATE_OBJECT_TYPE = 'rebate-agreement';
export const MAX_COVERED_CONTRACTS = 200;

export interface CoveredContract {
    contractId: number;
    number: string;
    name: string | null;
    counterpartyId: string;
}

const OPEN_COUNTERPARTIES = `SELECT pc."counterpartyId"::text AS id FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
    WHERE p.uuid = $1 AND pc."validFrom" <= current_date AND (pc."validTo" IS NULL OR pc."validTo" > current_date)`;

const CONTRACT_COLUMNS = `k.id AS "contractId", k.number, k.name, k."counterpartyId"`;

// Saved rows of the agreement, in contract order.
export function coveredContracts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
): Promise<CoveredContract[]> {
    return ctxQueryBounded<CoveredContract>(
        connection,
        ctx,
        `SELECT ${CONTRACT_COLUMNS} FROM rebate_agreement_contract c JOIN contract k ON k.id = c."contractId"
          WHERE c."agreementUuid" = $1 ORDER BY k.id`,
        [agreementUuid],
        MAX_COVERED_CONTRACTS,
    );
}

// What an agreement without a saved list covers: the active customer contracts of the partner's counterparties linked today.
export function defaultContracts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
): Promise<CoveredContract[]> {
    return ctxQueryBounded<CoveredContract>(
        connection,
        ctx,
        `SELECT ${CONTRACT_COLUMNS} FROM contract k
          WHERE k."counterpartyId" IN (${OPEN_COUNTERPARTIES}) AND k."isActive" AND k."isCustomerContract" IS TRUE ORDER BY k.id`,
        [partnerUuid],
        MAX_COVERED_CONTRACTS,
    );
}

// Contracts among the ids that are customer contracts of the partner's counterparties linked today.
export function contractsOfPartner(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
    contractIds: number[],
): Promise<CoveredContract[]> {
    return ctxQueryBounded<CoveredContract>(
        connection,
        ctx,
        `SELECT ${CONTRACT_COLUMNS} FROM contract k
          WHERE k.id = ANY($2::int[]) AND k."counterpartyId" IN (${OPEN_COUNTERPARTIES}) AND k."isCustomerContract" IS TRUE ORDER BY k.id`,
        [partnerUuid, contractIds],
        MAX_COVERED_CONTRACTS,
    );
}

// Call under the agreement lock; a saved list is never replaced.
export async function saveDefaultsIfEmpty(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
    partnerUuid: string,
): Promise<void> {
    const [saved] = await ctxQuery<unknown[]>(
        connection,
        ctx,
        `SELECT 1 FROM rebate_agreement_contract WHERE "agreementUuid" = $1 LIMIT 1`,
        [agreementUuid],
    );
    if (saved) return;
    const defaults = await defaultContracts(connection, ctx, partnerUuid);
    await insertCovered(
        connection,
        ctx,
        agreementUuid,
        defaults.map(c => c.contractId),
    );
}

export async function insertCovered(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
    contractIds: number[],
): Promise<void> {
    if (contractIds.length === 0) return;
    await ctxQuery(
        connection,
        ctx,
        `INSERT INTO rebate_agreement_contract (uuid, "agreementUuid", "contractId")
         SELECT gen_random_uuid(), $1, id FROM unnest($2::int[]) AS id ON CONFLICT DO NOTHING`,
        [agreementUuid, contractIds],
    );
}
