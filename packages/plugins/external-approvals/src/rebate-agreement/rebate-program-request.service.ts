import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { RebateFactPort, RebateProgramApprovalPort } from '@mivend/plugin-rebate';
import type { RebateProgramApprovalAttempt, RebateProgramFiling } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildRebateProgramBody } from './rebate-program-body';
import type { RebateProgramFacts } from './rebate-program-body';
import { scopeConditions } from './rebate-words';

type FactsRow = Omit<RebateProgramFacts, 'initiatorErpId' | 'participantsCount' | 'conditions'>;

const FACTS_SQL = `SELECT p.uuid AS "programUuid", p.number, p.version, p.currency, t.key AS "templateKey", t.name AS "ownTemplateName", p."templateVersion", p."periodFrom"::text AS "periodFrom",
        p."periodTo"::text AS "periodTo", p."settlementInterval", p.metric, p.scale,
        p."limitPerParticipant"::float8 AS "limitPerParticipant", p."limitProgram"::float8 AS "limitProgram",
        p."goalKind", p."goalAmount"::float8 AS "goalAmount", p."budgetPolicy", p.assortment, p.growth, p."belowFloorAllowed",
        p."fundingOwnPercent"::float8 AS "fundingOwnPercent", p."fundingSupplierPercent"::float8 AS "fundingSupplierPercent",
        s.uuid AS "scopeUuid", s.version AS "scopeVersion"
    FROM rebate_program p
    JOIN rebate_template t ON t.uuid = p."templateUuid"
    JOIN applicability_scope s ON s."ownerType" = 'rebate-program' AND s."ownerUuid" = p.uuid
        AND s.purpose = 'main' AND s."subjectType" = 'partner'
    WHERE p.uuid = $1`;

const LAST_SQL = `SELECT "documentVersion" AS version,
        CASE WHEN status = 'failed' THEN 'failed'
             WHEN status = 'completed' THEN COALESCE(outcome, 'completed') ELSE 'waiting' END AS state,
        "decisionComment" AS comment,
        CASE WHEN status = 'failed' OR outcome = 'invalidated' THEN "lastError" END AS detail
    FROM external_rebate_agreement_approval_request
    WHERE "documentUuid" = $1 ORDER BY "documentVersion" DESC LIMIT 1`;

// Programs share the outbox of rebate agreements; the approvalType of the body tells them apart.
@Injectable()
export class RebateProgramApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateProgramApprovalPort,
        private readonly rebateFacts: RebateFactPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({
            enqueue: (ctx, filing) => this.enqueue(ctx, filing),
            lastAttempt: (ctx, uuid) => this.lastAttempt(ctx, uuid),
        });
    }

    // One row per program version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, filing: RebateProgramFiling): Promise<void> {
        const { programUuid, initiatorErpId, participantsCount } = filing;
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [programUuid]);
        if (!row) throw new Error(`Rebate program ${programUuid} not found`);
        const { participants } = await this.rebateFacts.describeScopes(ctx, {
            kind: 'program',
            uuid: programUuid,
        });
        const body = buildRebateProgramBody(
            {
                ...row,
                initiatorErpId,
                participantsCount,
                conditions: scopeConditions(participants),
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalRebateAgreementApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                documentUuid: row.programUuid,
                documentVersion: row.version,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }

    private async lastAttempt(
        ctx: RequestContext,
        programUuid: string,
    ): Promise<RebateProgramApprovalAttempt | null> {
        const [row] = await ctxQuery<RebateProgramApprovalAttempt[]>(
            this.connection,
            ctx,
            LAST_SQL,
            [programUuid],
        );
        return row ?? null;
    }
}
