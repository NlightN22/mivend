import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { GrantRequestPort } from '@mivend/plugin-price-entry';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalGrantApprovalRequest } from '../entities/external-grant-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildGrantRequestBody } from './grant-request-body';

interface FactsRow {
    uuid: string;
    version: number;
    number: string;
    status: string;
    ruleErpId: string;
    initiatorErpId: string;
    payload: {
        percent: number;
        validTo: string;
        justification: string;
        counterpartyIds: string[] | null;
        supersedesDiscountRuleId: string | null;
    };
}

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class GrantApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: GrantRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, id) => this.enqueue(ctx, id) });
    }

    // One row per grant request version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, grantRequestId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(
            this.connection,
            ctx,
            `SELECT uuid, version, number, status, "ruleErpId", "initiatorErpId", payload
               FROM discount_grant_request WHERE id = $1`,
            [grantRequestId],
        );
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The discount grant request is not submitted');
        }
        const ids = row.payload.counterpartyIds ?? [];
        const counterparties = await ctxQuery<Array<{ erpId: string; name: string }>>(
            this.connection,
            ctx,
            `SELECT "erpId", COALESCE(NULLIF("shortName", ''), "legalName") AS name
               FROM counterparty WHERE id = ANY($1::int[]) ORDER BY id`,
            [ids.map(Number)],
        );
        if (ids.length === 0 || counterparties.length !== ids.length) {
            throw new UserInputError('The counterparties of the discount grant are not all known');
        }
        const body = buildGrantRequestBody(
            {
                grantRequestUuid: row.uuid,
                version: row.version,
                number: row.number,
                ruleErpId: row.ruleErpId,
                percent: row.payload.percent,
                validTo: new Date(row.payload.validTo).toISOString().slice(0, 10),
                counterparties,
                justification: row.payload.justification,
                supersedesDiscountRuleId: row.payload.supersedesDiscountRuleId,
                initiatorErpId: row.initiatorErpId,
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalGrantApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                grantRequestId,
                documentUuid: row.uuid,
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
