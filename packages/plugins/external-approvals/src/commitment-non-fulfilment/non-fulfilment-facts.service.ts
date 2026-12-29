import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { NonFulfilmentFacts } from './non-fulfilment-body';

const MAX_CANDIDATES = 5_000;
export const LOOKBACK_DAYS = 14;

const DAY = (column: string): string => `to_char(${column}, 'YYYY-MM-DD')`;
const END = 'COALESCE(cc."validTo", c."validTo")';

// The last judgement of the period is the cut-off written on its final day; without it nothing is filed.
const SELECT = `SELECT cc.uuid::text AS "commitmentUuid", cc.number AS "commitmentNumber", cc.kind, cc.scope,
        cc.target::text AS target, k.consumed::text AS consumed, c.currency, c.id AS "contractId",
        COALESCE(pa.name, NULLIF(p."shortName", ''), p."legalName") AS "partnerName",
        ${DAY('COALESCE(cc."validFrom", c."validFrom")')} AS "periodStart", ${DAY(END)} AS "periodEnd",
        COALESCE(a."customFieldsErpid", p."managerErpId") AS "initiatorErpId"
    FROM contract_commitment cc
    JOIN contract c ON c.id = cc."contractId"
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    JOIN contract_commitment_cutoff k ON k."commitmentId" = cc.id AND k."cutoffDate" = ${END}
    LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    LEFT JOIN partner pa ON pa.id = pc."partnerId"
    LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL
    WHERE cc."isActive" AND cc."closedOn" IS NULL AND c."isActive" AND p."isActive"
      AND ${END} < $1::date AND ${END} >= $1::date - ${LOOKBACK_DAYS}
      AND k.consumed < cc.target
      AND NOT EXISTS (SELECT 1 FROM external_commitment_non_fulfilment_request r
                       WHERE r."documentUuid" = cc.uuid AND r."periodEnd" = ${END})`;

// Reads the commitment, contract and cut-off tables of the commitment-tracking plugin directly, like the decision task does.
@Injectable()
export class NonFulfilmentFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    unfiled(ctx: RequestContext, today: string): Promise<NonFulfilmentFacts[]> {
        return ctxQueryBounded<NonFulfilmentFacts>(
            this.connection,
            ctx,
            `${SELECT} ORDER BY cc.id`,
            [today],
            MAX_CANDIDATES,
        );
    }

    async unfiledOf(
        ctx: RequestContext,
        today: string,
        commitmentUuid: string,
    ): Promise<NonFulfilmentFacts | null> {
        const [row] = await ctxQueryBounded<NonFulfilmentFacts>(
            this.connection,
            ctx,
            `${SELECT} AND cc.uuid = $2`,
            [today, commitmentUuid],
            1,
        );
        return row ?? null;
    }
}
