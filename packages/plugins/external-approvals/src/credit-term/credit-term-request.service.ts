import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { CreditTermRequestPort } from '@mivend/plugin-counterparty';
import { OverdueDaysAdapter } from '@mivend/plugin-deferred-payment';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalCreditTermApprovalRequest } from '../entities/external-credit-term-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildCreditTermBody } from './credit-term-body';

interface FactsRow {
    uuid: string;
    number: string;
    version: number;
    status: string;
    initiatorErpId: string;
    payload: {
        requestedExtraDays: number;
        requestedAmount: number | null;
        currentTermDays: number;
        justification: string;
    };
    counterpartyId: number | null;
    counterpartyErpId: string;
    name: string | null;
    managerErpId: string | null;
    currency: string | null;
}

const FACTS_SQL = `SELECT r.uuid, r.number, r.version, r.status, r."initiatorErpId", r.payload, r."counterpartyErpId",
        c.id AS "counterpartyId", COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name,
        c."managerErpId", (SELECT "defaultCurrencyCode" FROM channel ORDER BY id LIMIT 1) AS currency
    FROM credit_term_request r LEFT JOIN counterparty c ON c."erpId" = r."counterpartyErpId"
    WHERE r.id = $1`;

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class CreditTermApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: CreditTermRequestPort,
        private readonly overdue: OverdueDaysAdapter,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, id) => this.enqueue(ctx, id) });
    }

    // Days without an overdue amount in the request currency are not sent: the route follows days.
    private async overdueDaysWithAmount(
        ctx: RequestContext,
        counterpartyId: number,
        currency: string,
    ): Promise<number> {
        const picture = await this.overdue.pictureFor(ctx, String(counterpartyId), currency);
        return picture.amountKopecks > 0 ? picture.days : 0;
    }

    // One row per request version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, requestId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [requestId]);
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The payment term request is not submitted');
        }
        if (row.counterpartyId === null || !row.name) {
            throw new UserInputError('The counterparty of the payment term request is unknown');
        }
        if (!row.currency) {
            throw new UserInputError('The default currency of the channel is not set');
        }
        const body = buildCreditTermBody(
            {
                requestUuid: row.uuid,
                number: row.number,
                version: row.version,
                counterpartyId: row.counterpartyId,
                counterpartyErpId: row.counterpartyErpId,
                counterpartyName: row.name,
                currency: row.currency,
                currentTermDays: row.payload.currentTermDays,
                requestedExtraDays: row.payload.requestedExtraDays,
                overdueDays: await this.overdueDaysWithAmount(
                    ctx,
                    row.counterpartyId,
                    row.currency,
                ),
                amount: Math.max(0, row.payload.requestedAmount ?? 0),
                justification: row.payload.justification,
                initiatorErpId: row.initiatorErpId,
                managerErpId: row.managerErpId,
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalCreditTermApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                termRequestId: requestId,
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
