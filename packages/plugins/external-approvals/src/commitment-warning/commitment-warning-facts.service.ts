import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { CommitmentWarningFacts } from './commitment-warning-body';
import { FORECAST_DAYS } from './commitment-warning-plan';

const DAY = (column: string): string => `to_char(${column}, 'YYYY-MM-DD')`;
const END = 'COALESCE(cc."validTo", c."validTo")';
const MAX_CANDIDATES = 50_000;

const FROM = `FROM contract_commitment_fact f
    JOIN contract_commitment cc ON cc.id = f."commitmentId"
    JOIN contract c ON c.id = cc."contractId"
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    LEFT JOIN partner pa ON pa.id = pc."partnerId"
    LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL`;

const FACTS_SQL = `SELECT cc.uuid::text AS "commitmentUuid", cc.number AS "commitmentNumber", cc.kind, cc.scope,
        cc.target::text AS target, c.id AS "contractId",
        COALESCE(pa.name, NULLIF(p."shortName", ''), p."legalName") AS "partnerName",
        NULLIF(p."shortName", '') AS "counterpartyName",
        COALESCE(a."customFieldsErpid", p."managerErpId") AS "ownerErpId",
        ${DAY('COALESCE(cc."validFrom", c."validFrom")')} AS "periodStart", ${DAY(END)} AS "periodEnd",
        f."forecastRatio"::text AS "forecastRatio", f.state,
        (cc."isActive" AND cc."closedOn" IS NULL AND c."isActive" AND p."isActive") AS live,
        EXISTS (SELECT 1 FROM external_commitment_non_fulfilment_request r
                 WHERE r."documentUuid" = cc.uuid AND r."periodEnd" = ${END}) AS filed
    ${FROM} WHERE cc.uuid = $1`;

export interface WarningCommitmentFacts extends CommitmentWarningFacts {
    state: string;
    live: boolean;
    filed: boolean;
}

// Reads the fact and commitment tables of the commitment-tracking plugin directly, like the decision task does.
@Injectable()
export class CommitmentWarningFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(
        ctx: RequestContext,
        commitmentUuid: string,
    ): Promise<WarningCommitmentFacts | null> {
        const [row] = await ctxQueryBounded<WarningCommitmentFacts>(
            this.connection,
            ctx,
            FACTS_SQL,
            [commitmentUuid],
            1,
        );
        return row ?? null;
    }

    // Commitments in the forecast window below the target, plus those with an open task (to close them).
    candidateUuids(ctx: RequestContext, today: string): Promise<Array<{ uuid: string }>> {
        return ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT cc.uuid::text AS uuid ${FROM}
              WHERE f."forecastRatio" < 1 AND f.state NOT IN ('GRACE', 'UNAVAILABLE', 'STALE')
                AND ${END} >= $1::date AND ${END} <= $1::date + $2::int
                AND cc."isActive" AND cc."closedOn" IS NULL AND c."isActive" AND p."isActive"
             UNION
             SELECT "commitmentUuid"::text FROM external_commitment_warning_task WHERE status = 'open'`,
            [today, FORECAST_DAYS],
            MAX_CANDIDATES,
        );
    }
}
