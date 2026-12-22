import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { PartnerFollowupFacts } from './partner-followup-body';
import { FOLLOWUP_ASSIGNEE_ERP_ID_SQL, FOLLOWUP_ASSIGNEE_JOINS } from './partner-followup-owner';

const MAX_CANDIDATES = 5_000;
const NEW_RECORD_WINDOW = `interval '30 days'`;

const FROM = `FROM partner_lifecycle_record r
    JOIN partner_lifecycle_transition t ON t.id = r."transitionId"
    JOIN partner p ON p.id = r."partnerId"
    JOIN partner_lifecycle_reason rs ON rs.id = r."reasonId"
    LEFT JOIN partner_lifecycle_state cur ON cur."partnerId" = p.id
    ${FOLLOWUP_ASSIGNEE_JOINS}`;

const FACTS_SQL = `SELECT r.uuid::text AS "recordUuid", p.id AS "partnerId", p.uuid::text AS "partnerUuid", p.number AS "partnerNumber",
        p.name AS "partnerName", t."toState" AS state, t."fromState" AS "previousState",
        rs.code AS "reasonCode", rs.title AS "reasonTitle", r.comment, r."actionText",
        to_char(r."followUpOn", 'YYYY-MM-DD') AS "dueDate", ${FOLLOWUP_ASSIGNEE_ERP_ID_SQL} AS "ownerErpId",
        (r."followUpOn" IS NOT NULL AND r."followUpOutcome" IS NULL AND p."retiredIntoPartnerId" IS NULL
            AND COALESCE(cur.state, '') <> 'recovered') AS live
    ${FROM} WHERE r.uuid = $1`;

export interface LiveFollowupFacts extends PartnerFollowupFacts {
    live: boolean;
}

// Reads the lifecycle tables of the partners plugin directly, like the commitment decision reads the commitment tables.
@Injectable()
export class PartnerFollowupFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(ctx: RequestContext, recordUuid: string): Promise<LiveFollowupFacts | null> {
        const [row] = await ctxQueryBounded<LiveFollowupFacts>(
            this.connection,
            ctx,
            FACTS_SQL,
            [recordUuid],
            1,
        );
        return row ?? null;
    }

    // Recent records with a follow-up date and no task yet, plus every record with an open task (to close it).
    candidateUuids(ctx: RequestContext): Promise<Array<{ uuid: string }>> {
        return ctxQueryBounded<{ uuid: string }>(
            this.connection,
            ctx,
            `SELECT r.uuid::text AS uuid FROM partner_lifecycle_record r
               WHERE r."followUpOn" IS NOT NULL AND r."followUpOutcome" IS NULL
                 AND r."createdAt" > now() - ${NEW_RECORD_WINDOW}
                 AND NOT EXISTS (SELECT 1 FROM external_partner_followup_task k WHERE k."recordUuid" = r.uuid)
             UNION
             SELECT "recordUuid"::text FROM external_partner_followup_task WHERE status = 'open'`,
            [],
            MAX_CANDIDATES,
        );
    }
}
