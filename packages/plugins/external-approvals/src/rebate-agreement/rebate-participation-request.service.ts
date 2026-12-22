import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { partnerTakenSql, RebateParticipationApprovalPort } from '@mivend/plugin-rebate';
import type { RebateParticipationFiling } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { RebateRequestCancelService } from './rebate-request-cancel.service';
import { buildRebateParticipationBody } from './rebate-participation-body';
import type { RebateParticipationFacts } from './rebate-participation-body';

type FactsRow = Omit<RebateParticipationFacts, 'initiatorErpId'>;

const FACTS_SQL = `SELECT x.uuid AS "participationUuid", x.attempt, p.uuid AS "programUuid", p.number AS "programNumber", p.currency,
        x."partnerUuid", pt.id AS "partnerId", pt.name AS "partnerName", x."countedFrom"::text AS "rejoinDate",
        x."previousExitDate"::text AS "previousExitDate", x."rejoinComment" AS comment,
        x."goalPartnerCommitmentUuid"::text AS "goalCommitmentId", x."goalAmount"::float8 AS "goalAmount",
        CASE WHEN p."limitPerParticipant" IS NOT NULL THEN GREATEST(p."limitPerParticipant" - ${partnerTakenSql('p.uuid', 'x."partnerUuid"', 'x.uuid')}, 0) END::float8 AS "limitPerParticipant", p.scale
    FROM rebate_program_participation x
    JOIN rebate_program p ON p.uuid = x."programUuid"
    JOIN partner pt ON pt.uuid = x."partnerUuid"
    WHERE x.uuid = $1 LIMIT 1`;

// A rejoin shares the outbox of rebate agreements; the approvalType of the body tells them apart.
@Injectable()
export class RebateParticipationApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateParticipationApprovalPort,
        private readonly cancels: RebateRequestCancelService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({
            enqueue: (ctx, filing) => this.enqueue(ctx, filing),
            withdraw: (ctx, uuid) => this.cancels.markOpen(ctx, uuid),
        });
    }

    // One row per attempt: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, filing: RebateParticipationFiling): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [
            filing.participationUuid,
        ]);
        if (!row) throw new Error(`Rebate participation ${filing.participationUuid} not found`);
        const body = buildRebateParticipationBody(
            { ...row, initiatorErpId: filing.initiatorErpId },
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
                documentUuid: row.participationUuid,
                documentVersion: row.attempt,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
