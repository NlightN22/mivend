import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { ContractTermFacts } from './contract-term-body';
import type { ContractTermRow } from './contract-term-state';

const MAX_CANDIDATES = 50_000;

const FACTS_SQL = `SELECT c.id AS "contractId", c.uuid::text AS "contractUuid", c.number AS "contractNumber",
        p.id AS "counterpartyId", p."erpId" AS "counterpartyErpId",
        COALESCE(NULLIF(p."legalName", ''), NULLIF(p."shortName", '')) AS "counterpartyName",
        pt.uuid::text AS "partnerUuid", pt.number AS "partnerNumber", pt.name AS "partnerName",
        COALESCE(a."customFieldsErpid", p."managerErpId") AS "ownerErpId",
        (c."isActive" AND p."isActive") AS live, c."autoRenewal", c."renewalNoticeDays",
        to_char(c."validTo", 'YYYY-MM-DD') AS "validTo", to_char(c."finishedOn", 'YYYY-MM-DD') AS "finishedOn",
        c."closeBlockers"
    FROM contract c
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL
    LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    LEFT JOIN partner pt ON pt.id = pc."partnerId"
    WHERE c.uuid = $1`;

export type ContractTermContract = ContractTermFacts & ContractTermRow;

// A system read without visibility scope: the task goes to the counterparty's own manager.
@Injectable()
export class ContractTermFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, contractUuid: string): Promise<ContractTermContract | null> {
        const [row] = await ctxQueryBounded<ContractTermContract>(
            this.connection,
            ctx,
            FACTS_SQL,
            [contractUuid],
            1,
        );
        return row ?? null;
    }

    // Running terms whose deadline is within the furthest threshold, the blocked contracts and every open task.
    async candidateUuids(
        ctx: RequestContext,
        today: string,
        furthestDays: number | null,
        blockedIds: number[],
    ): Promise<string[]> {
        const rows = await ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT c.uuid::text AS uuid FROM contract c
              WHERE c."isActive" AND c."finishedOn" IS NULL AND c."validTo" >= $1::date
                AND (CASE WHEN c."autoRenewal" THEN c."validTo" - COALESCE(c."renewalNoticeDays", 0)
                          ELSE c."validTo" END) BETWEEN $1::date AND $1::date + $2::int
             UNION SELECT uuid::text FROM contract WHERE id = ANY($3::int[])
             UNION SELECT "contractUuid"::text FROM external_contract_term_task WHERE status = 'open'`,
            [today, furthestDays, blockedIds],
            MAX_CANDIDATES,
        );
        return rows.map(row => row.uuid);
    }
}
