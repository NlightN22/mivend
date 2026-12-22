import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { CommitmentDecisionFacts } from './commitment-decision-body';

const DAY = (column: string): string => `to_char(${column}, 'YYYY-MM-DD')`;
const MAX_CANDIDATES = 50_000;

const FROM = `FROM contract_commitment_fact f
    JOIN contract_commitment cc ON cc.id = f."commitmentId"
    JOIN contract c ON c.id = cc."contractId"
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    LEFT JOIN partner pa ON pa.id = pc."partnerId"
    LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL`;

const FACTS_SQL = `SELECT cc.id AS "commitmentId", cc.uuid AS "commitmentUuid", cc.number AS "commitmentNumber", cc.kind,
        cc.target::text AS target, c.id AS "contractId", p.id AS "counterpartyId", c.uuid AS "contractUuid", c.number AS "contractNumber", c.currency,
        pa.uuid AS "partnerUuid", p."shortName" AS "counterpartyName",
        COALESCE(a."customFieldsErpid", p."managerErpId") AS "ownerErpId",
        ${DAY('COALESCE(cc."validFrom", c."validFrom")')} AS "periodStart",
        ${DAY('COALESCE(cc."validTo", c."validTo")')} AS "periodEnd",
        f.ratio::text AS ratio, f.consumed::text AS consumed, f."planToDate"::text AS "planToDate",
        f."paceRequired"::text AS "paceRequired", f."paceActual"::text AS "paceActual", f.unreachable,
        f."decisionResolution", f."decisionReason",
        f."leftOut" IS NOT NULL AS "hasLeftOut",
        (cc."isActive" AND c."isActive" AND p."isActive") AS live
    ${FROM} WHERE cc.uuid = $1`;

export interface LiveCommitmentFacts extends CommitmentDecisionFacts {
    live: boolean;
}

// Reads the fact and commitment tables of the commitment-tracking plugin directly, like the plan review reads the plan tables.
@Injectable()
export class CommitmentDecisionFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, commitmentUuid: string): Promise<LiveCommitmentFacts | null> {
        const [row] = await ctxQueryBounded<LiveCommitmentFacts>(
            this.connection,
            ctx,
            FACTS_SQL,
            [commitmentUuid],
            1,
        );
        return row ?? null;
    }

    // Unreachable and undecided live commitments, plus those with an open task (to close them).
    candidateUuids(ctx: RequestContext): Promise<Array<{ uuid: string }>> {
        return ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT cc.uuid::text AS uuid ${FROM}
              WHERE f.unreachable AND f."decisionResolution" IS NULL
                AND cc."isActive" AND c."isActive" AND p."isActive"
             UNION
             SELECT "commitmentUuid"::text FROM external_commitment_decision_task WHERE status = 'open'`,
            [],
            MAX_CANDIDATES,
        );
    }
}
