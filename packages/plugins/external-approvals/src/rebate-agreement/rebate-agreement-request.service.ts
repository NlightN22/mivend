import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { RebateApprovalPort, RebateFactPort } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildRebateAgreementBody } from './rebate-agreement-body';
import type { RebateAgreementFacts } from './rebate-agreement-body';

type FactsRow = Omit<
    RebateAgreementFacts,
    'initiatorErpId' | 'scopeSize' | 'brandIds' | 'categoryIds'
> & { scopeSize: string };

const FACTS_SQL = `SELECT a.uuid AS "agreementUuid", a.number, a.version, a.currency, a."partnerUuid",
        p.name AS "partnerName", t.key AS "templateKey", t."nameKey" AS "templateName",
        a."templateVersion", a."periodFrom"::text AS "periodFrom", a."periodTo"::text AS "periodTo",
        a."settlementInterval", a.metric, a.scale, a."limitAmount"::float8 AS "limitAmount",
        a."goalAmount"::float8 AS "goalAmount", a."goalCommitmentUuid",
        (SELECT count(*) FROM partner_counterparty pc WHERE pc."partnerId" = p.id AND pc."validTo" IS NULL) AS "scopeSize"
    FROM rebate_agreement a
    JOIN partner p ON p.uuid = a."partnerUuid"
    JOIN rebate_template t ON t.uuid = a."templateUuid"
    WHERE a.uuid = $1`;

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
        const { scopeSize, ...facts } = row;
        const filter = await this.rebateFacts.scopeFilter(
            ctx,
            { kind: 'agreement', uuid: agreementUuid },
            row.partnerUuid,
        );
        const included = (list: 'manufacturerIds' | 'productCategoryIds'): string[] => [
            ...new Set((filter?.include ?? []).flatMap(c => c[list] ?? [])),
        ];
        const body = buildRebateAgreementBody(
            {
                ...facts,
                scopeSize: filter?.counterpartyIds?.length ?? Number(scopeSize),
                brandIds: included('manufacturerIds'),
                categoryIds: included('productCategoryIds'),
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
