import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { RebateSettlementApprovalPort } from '@mivend/plugin-rebate';
import type { RebateSettlementFiling } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { recipientRef } from './rebate-recipient-ref';
import { buildRebateSettlementBody } from './rebate-settlement-body';
import type { RebateSettlementFacts } from './rebate-settlement-body';

type FactsRow = Omit<RebateSettlementFacts, 'initiatorErpId' | 'recipient'> & {
    recipientId: string | null;
    recipientName: string | null;
};

const FACTS_SQL = `SELECT s.uuid AS "settlementUuid", s.number, s.revision, s.kind, o.number AS "linkedSettlementNumber",
        COALESCE(pr.currency, a.currency) AS currency, p.uuid AS "partnerUuid", p.id AS "partnerId",
        p.name AS "partnerName", r."erpId" AS "recipientId", r.name AS "recipientName",
        CASE WHEN s."programUuid" IS NULL THEN 'agreement' ELSE 'program' END AS "basisKind",
        COALESCE(pr.uuid, a.uuid) AS "basisUuid", COALESCE(pr.number, a.number) AS "basisNumber",
        t.key AS "templateKey", t.name AS "ownTemplateName",
        s."periodFrom"::text AS "periodFrom", s."periodTo"::text AS "periodTo",
        s."factBase"::float8 AS turnover, s."ratePercent"::float8 AS "ratePercent",
        s.assortment, s.amount::float8 AS "calculatedAmount", s."adjustmentAmount"::float8 AS "adjustmentAmount",
        ARRAY(SELECT j.reason::text FROM rebate_settlement_adjustment j
               WHERE j."settlementUuid" = s.uuid ORDER BY j.id LIMIT 100) AS "adjustmentReasons"
    FROM rebate_settlement s
    LEFT JOIN rebate_settlement o ON o.uuid = s."correctsSettlementUuid"
    LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
    LEFT JOIN rebate_program_participation pp ON s."programUuid" IS NOT NULL AND pp.uuid = s."agreementUuid"
    LEFT JOIN rebate_program pr ON pr.uuid = s."programUuid"
    LEFT JOIN counterparty r ON r.id = COALESCE(a."recipientCounterpartyId", pp."recipientCounterpartyId")
    JOIN partner p ON p.uuid = COALESCE(pp."partnerUuid", a."partnerUuid")
    JOIN rebate_template t ON t.uuid = COALESCE(pr."templateUuid", a."templateUuid")
    WHERE s.uuid = $1`;

// Settlements share the outbox of rebate agreements; the approvalType of the body tells them apart.
@Injectable()
export class RebateSettlementApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateSettlementApprovalPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, filing) => this.enqueue(ctx, filing) });
    }

    // One row per settlement revision: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, filing: RebateSettlementFiling): Promise<void> {
        const { settlementUuid, initiatorErpId } = filing;
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [settlementUuid]);
        if (!row) throw new Error(`Rebate settlement ${settlementUuid} not found`);
        const body = buildRebateSettlementBody(
            {
                ...row,
                recipient: recipientRef(row.recipientId, row.recipientName),
                initiatorErpId,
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
                documentUuid: row.settlementUuid,
                documentVersion: row.revision,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
