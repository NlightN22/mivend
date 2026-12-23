import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    type CommitmentTerms,
    RebateApprovalPort,
    RebateFactPort,
    type RecipientChangeFiling,
} from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildRebateAgreementBody } from './rebate-agreement-body';
import type { CommitmentTarget, RebateAgreementFacts } from './rebate-agreement-body';
import { namedGoods } from './rebate-goods-names';
import { recipientRef } from './rebate-recipient-ref';
import { templateName } from './rebate-words';

type FactsRow = Omit<
    RebateAgreementFacts,
    | 'initiatorErpId'
    | 'scopeSize'
    | 'brandIds'
    | 'categoryIds'
    | 'goods'
    | 'counterpartyScope'
    | 'commitmentTarget'
    | 'templateName'
    | 'recipient'
    | 'hasCommitments'
> & {
    hasCommitments: boolean;
    commitmentTerms: CommitmentTerms | null;
    recipientId: string | null;
    recipientName: string | null;
    scopeSize: string;
    ownTemplateName: string | null;
};

const FACTS_SQL = `SELECT a.uuid AS "agreementUuid", a.number, a.version, a.currency, a."partnerUuid",
        p.name AS "partnerName", p.id AS "partnerId", t.key AS "templateKey", t.name AS "ownTemplateName",
        a."templateVersion", a."periodFrom"::text AS "periodFrom", a."periodTo"::text AS "periodTo",
        a."settlementInterval", a.metric, a.scale, a."scaleMethod", a."limitAmount"::float8 AS "limitAmount",
        a."goalAmount"::float8 AS "goalAmount", a."goalPartnerCommitmentUuid",
        a."goalSnapshotAmount"::float8 AS "goalSnapshotAmount", a."commitmentTerms", a.assortment, a.growth, a."belowFloorAllowed",
        a."fundingOwnPercent"::float8 AS "fundingOwnPercent", a."fundingSupplierPercent"::float8 AS "fundingSupplierPercent",
        (a."goalPartnerCommitmentUuid" IS NOT NULL OR EXISTS (SELECT 1 FROM partner_commitment pcm
           WHERE pcm."partnerId" = p.id AND pcm.status = 'effective' AND pcm."validTo" >= CURRENT_DATE)) AS "hasCommitments",
        r."erpId" AS "recipientId", r."shortName" AS "recipientName",
        (SELECT count(*) FROM partner_counterparty pc WHERE pc."partnerId" = p.id AND pc."validTo" IS NULL) AS "scopeSize"
    FROM rebate_agreement a
    JOIN partner p ON p.uuid = a."partnerUuid"
    JOIN rebate_template t ON t.uuid = a."templateUuid"
    LEFT JOIN counterparty r ON r.id = COALESCE($2::int, a."recipientCounterpartyId")
    WHERE a.uuid = $1`;

// The snapshot copied into the filed version, in minor units of the agreement currency.
function targetOf(row: FactsRow): CommitmentTarget | null {
    const terms = row.commitmentTerms;
    if (terms) {
        return terms.kind === 'weight'
            ? { value: terms.target, unit: 'kg' }
            : { value: terms.target, currency: row.currency };
    }
    if (row.goalPartnerCommitmentUuid === null || row.goalSnapshotAmount === null) return null;
    return { value: row.goalSnapshotAmount, currency: row.currency };
}

// Writes the outbox row inside the submit transaction; the sender task does the HTTP call later.
@Injectable()
export class RebateAgreementApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateApprovalPort,
        private readonly rebateFacts: RebateFactPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({
            enqueue: (ctx, uuid, erpId, change) => this.enqueue(ctx, uuid, erpId, change),
        });
    }

    // One row per agreement version: a repeat of the same filing is a no-op.
    async enqueue(
        ctx: RequestContext,
        agreementUuid: string,
        initiatorErpId: string,
        change?: RecipientChangeFiling,
    ): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [
            agreementUuid,
            change?.counterpartyId ?? null,
        ]);
        if (!row) throw new Error(`Rebate agreement ${agreementUuid} not found`);
        const { goods, counterparties } = await this.rebateFacts.describeScopes(
            ctx,
            { kind: 'agreement', uuid: agreementUuid },
            row.partnerUuid,
        );
        const included = (list: 'manufacturerIds' | 'productCategoryIds'): string[] => [
            ...new Set((goods?.include ?? []).flatMap(c => c[list] ?? [])),
        ];
        const count = counterparties?.count ?? null;
        const body = buildRebateAgreementBody(
            {
                ...row,
                templateName: templateName(row.templateKey, row.ownTemplateName),
                scopeSize: count ?? Number(row.scopeSize),
                brandIds: included('manufacturerIds'),
                categoryIds: included('productCategoryIds'),
                goods: await namedGoods(this.connection, ctx, goods),
                counterpartyScope:
                    counterparties && count !== null
                        ? { id: counterparties.id, version: counterparties.version, count }
                        : null,
                recipient: recipientRef(row.recipientId, row.recipientName),
                commitmentTarget: targetOf(row),
                // A money commitment prices the concession; it is not sent as a goal figure of its own.
                goalSnapshotAmount:
                    row.commitmentTerms?.kind === 'amount'
                        ? row.commitmentTerms.target
                        : row.goalSnapshotAmount,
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
                documentUuid: change?.uuid ?? row.agreementUuid,
                documentVersion: change ? 1 : row.version,
                requestBody: (change
                    ? { ...body, documentId: change.uuid, documentVersion: 1 }
                    : body) as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
