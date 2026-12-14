import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { RebateAgreementError, RebateApprovalPort, RebateFactPort } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildRebateAgreementBody } from './rebate-agreement-body';
import type { CommitmentTarget, RebateAgreementFacts } from './rebate-agreement-body';
import { namedGoods } from './rebate-goods-names';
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
> & {
    scopeSize: string;
    ownTemplateName: string | null;
    commitmentKind: string | null;
    commitmentTarget: string | null;
    commitmentCurrency: string | null;
};

const FACTS_SQL = `SELECT a.uuid AS "agreementUuid", a.number, a.version, a.currency, a."partnerUuid",
        p.name AS "partnerName", t.key AS "templateKey", t.name AS "ownTemplateName",
        a."templateVersion", a."periodFrom"::text AS "periodFrom", a."periodTo"::text AS "periodTo",
        a."settlementInterval", a.metric, a.scale, a."limitAmount"::float8 AS "limitAmount",
        a."goalAmount"::float8 AS "goalAmount", a."goalCommitmentUuid",
        r.name AS "recipientName",
        cc.kind AS "commitmentKind", cc.target::text AS "commitmentTarget", k.currency AS "commitmentCurrency",
        (SELECT count(*) FROM partner_counterparty pc WHERE pc."partnerId" = p.id AND pc."validTo" IS NULL) AS "scopeSize"
    FROM rebate_agreement a
    JOIN partner p ON p.uuid = a."partnerUuid"
    JOIN rebate_template t ON t.uuid = a."templateUuid"
    LEFT JOIN counterparty r ON r.id = a."recipientCounterpartyId"
    LEFT JOIN contract_commitment cc ON cc.uuid::text = a."goalCommitmentUuid"::text
    LEFT JOIN contract k ON k.id = cc."contractId"
    WHERE a.uuid = $1`;

// Money in minor units of the contract currency, a volume in units; nothing when neither can be said.
function targetOf(row: FactsRow): CommitmentTarget | null {
    if (row.commitmentTarget === null) return null;
    const value = Number(row.commitmentTarget);
    if (row.commitmentKind === 'volume') return { value, unit: 'ед.' };
    const currency = row.commitmentCurrency ?? '';
    return /^[A-Z]{3}$/.test(currency) ? { value: Math.round(value * 100), currency } : null;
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
        this.port.register({ enqueue: (ctx, uuid, erpId) => this.enqueue(ctx, uuid, erpId) });
    }

    // One row per agreement version: a repeat of the same filing is a no-op.
    async enqueue(
        ctx: RequestContext,
        agreementUuid: string,
        initiatorErpId: string,
    ): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [agreementUuid]);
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
        // Unknown matches leave nowhere to name the recipient to the approver.
        if (counterparties && count === null) throw new RebateAgreementError('SCOPE_UNKNOWN');
        const body = buildRebateAgreementBody(
            {
                ...row,
                templateName: templateName(row.templateKey, row.ownTemplateName),
                scopeSize: count ?? Number(row.scopeSize),
                brandIds: included('manufacturerIds'),
                categoryIds: included('productCategoryIds'),
                goods: await namedGoods(this.connection, ctx, goods),
                counterpartyScope: counterparties
                    ? { id: counterparties.id, version: counterparties.version, count: count ?? 0 }
                    : {
                          id: `partner:${row.partnerUuid}`,
                          version: 1,
                          count: Number(row.scopeSize),
                          all: true,
                      },
                commitmentTarget: targetOf(row),
                initiatorErpId,
            },
            { sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID },
        );
        await this.connection
            .getRepository(ctx, ExternalRebateAgreementApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                documentUuid: row.agreementUuid,
                documentVersion: row.version,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
