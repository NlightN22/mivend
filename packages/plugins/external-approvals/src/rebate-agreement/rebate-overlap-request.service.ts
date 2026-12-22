import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { RebateOverlapApprovalPort } from '@mivend/plugin-rebate';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalRebateAgreementApprovalRequest } from '../entities/external-rebate-agreement-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildRebateOverlapBody } from './rebate-overlap-body';
import type { RebateOverlapFacts } from './rebate-overlap-body';

type FactsRow = Omit<RebateOverlapFacts, 'initiatorErpId' | 'capPercent' | 'totalPayout'> & {
    capPercent: string | null;
    totalPayout: string | null;
};

const FACTS_SQL = `SELECT o.uuid AS "overlapUuid", o.number, o."partnerUuid", p.id AS "partnerId", p.name AS "partnerName", o.mode,
        o."capPercent"::text AS "capPercent", o.priority, o.items, o.currency, o."totalPayout"::text AS "totalPayout"
    FROM rebate_overlap_approval o JOIN partner p ON p.uuid = o."partnerUuid"
    WHERE o.uuid = $1`;

// Overlaps share the outbox of rebate agreements; the approvalType of the body tells them apart.
@Injectable()
export class RebateOverlapApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateOverlapApprovalPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, uuid, erpId) => this.enqueue(ctx, uuid, erpId) });
    }

    // One row per overlap (it has one version): a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, overlapUuid: string, initiatorErpId: string): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [overlapUuid]);
        if (!row) throw new Error(`Rebate overlap ${overlapUuid} not found`);
        const body = buildRebateOverlapBody(
            {
                ...row,
                capPercent: row.capPercent === null ? null : Number(row.capPercent),
                totalPayout: row.totalPayout === null ? null : Number(row.totalPayout),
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
                documentUuid: row.overlapUuid,
                documentVersion: 1,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
