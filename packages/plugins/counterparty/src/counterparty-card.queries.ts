import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, getManyBounded } from 'shared';

import { notActingProfileSql } from './acting-profile';
import { INN_DIGITS_SQL, normalizeInn } from './counterparty-inn-guard';
import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import { Counterparty } from './entities/counterparty.entity';

const MAX_TWINS = 20;

export interface InnTwin {
    id: string;
    shortName: string;
    hasPortalAccess: boolean;
}

export interface ContractPaymentTerm {
    days: number | null;
    contractNumber: string | null;
    contractName: string | null;
    otherContractsDiffer: boolean;
}

// Only the twins the caller may see; the INN badge itself still tells that one exists.
export async function findInnTwins(
    connection: TransactionalConnection,
    accessScope: AccessScopeService,
    ctx: RequestContext,
    counterparty: Pick<Counterparty, 'id' | 'inn'>,
): Promise<InnTwin[]> {
    const inn = normalizeInn(counterparty.inn);
    if (!inn) return [];
    const qb = connection
        .getRepository(ctx, Counterparty)
        .createQueryBuilder('c')
        .where(`c.id <> :self AND c.isActive = true AND ${INN_DIGITS_SQL} = :inn`, {
            self: counterparty.id,
            inn,
        })
        .orderBy('c.shortName', 'ASC')
        .addOrderBy('c.id', 'ASC')
        .take(MAX_TWINS);
    const visible = await applyCounterpartyVisibilityScope(accessScope, ctx, qb);
    const twins = await getManyBounded(visible, MAX_TWINS);
    if (twins.length === 0) return [];
    const linked = await ctxQuery<Array<{ id: string }>>(
        connection,
        ctx,
        `SELECT DISTINCT cu."customFieldsCounterpartyid"::text AS id FROM customer cu
          WHERE cu."customFieldsCounterpartyid"::text = ANY($1) AND cu."deletedAt" IS NULL
            AND ${notActingProfileSql('cu')}`,
        [twins.map(t => String(t.id))],
    );
    const withAccess = new Set(linked.map(row => row.id));
    return twins.map(t => ({
        id: String(t.id),
        shortName: t.shortName,
        hasPortalAccess: withAccess.has(String(t.id)),
    }));
}

// The main contract decides (ADR-008); "differ" says another running contract has other days.
export async function findContractPaymentTerm(
    connection: TransactionalConnection,
    ctx: RequestContext,
    counterparty: Pick<Counterparty, 'id' | 'mainContractId'>,
): Promise<ContractPaymentTerm> {
    const [row] = await ctxQuery<ContractPaymentTerm[]>(
        connection,
        ctx,
        `WITH running AS (
             SELECT "erpId", number, name, "paymentDelayDays" AS days FROM contract
              WHERE "counterpartyId" = $1 AND "isActive" = true AND "finishedOn" IS NULL
                AND "isCustomerContract" IS NOT FALSE
         ), main AS (SELECT * FROM running WHERE "erpId" = $2 LIMIT 1)
         SELECT (SELECT days FROM main) AS days,
                (SELECT number FROM main) AS "contractNumber",
                (SELECT name FROM main) AS "contractName",
                EXISTS (SELECT 1 FROM running r, main m
                         WHERE r.days IS DISTINCT FROM m.days) AS "otherContractsDiffer"`,
        [String(counterparty.id), counterparty.mainContractId],
    );
    return row;
}
