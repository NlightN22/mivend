import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { orderCounterpartyJoinSql } from '@mivend/plugin-erp-order';
import { ReservationTermRequestPort } from '@mivend/plugin-reservation';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalReservationApprovalRequest } from '../entities/external-reservation-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildReservationTermBody } from './reservation-term-body';
import { withdrawTermOutbox } from './reservation-term-withdraw';

interface FactsRow {
    uuid: string;
    number: string;
    version: number;
    status: string;
    currentExpiry: string | null;
    requestedDays: number;
    totalDays: number;
    prepaid: boolean;
    justification: string | null;
    initiatorErpId: string;
    orderCode: string;
    counterpartyId: number | null;
    counterpartyErpId: string | null;
    managerErpId: string | null;
    name: string | null;
}

const FACTS_SQL = `SELECT r.uuid, r.number, r.version, r.status,
        to_char(r."currentExpiresAt", 'YYYY-MM-DD') AS "currentExpiry", r."requestedDays", r."totalDays",
        r.prepaid, r.justification, r."initiatorErpId", o.code AS "orderCode",
        counterparty.id AS "counterpartyId", counterparty."erpId" AS "counterpartyErpId", counterparty."managerErpId",
        COALESCE(NULLIF(counterparty."shortName", ''), counterparty."legalName") AS name
    FROM reservation_term_request r
    JOIN "order" o ON o.id = CASE WHEN r."orderId" ~ '^[1-9][0-9]{0,8}$' THEN r."orderId"::int END
    LEFT JOIN "customer" customer ON customer.id = o."customerId"
    LEFT JOIN "counterparty" counterparty ON ${orderCounterpartyJoinSql('o')}
    WHERE r.id = $1`;

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class ReservationTermApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: ReservationTermRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({
            enqueue: (ctx, id) => this.enqueue(ctx, id),
            withdraw: (ctx, id, version) => withdrawTermOutbox(this.connection, ctx, id, version),
        });
    }

    // One row per request version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, requestId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [requestId]);
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The reservation term request is not submitted');
        }
        if (row.counterpartyId === null || !row.counterpartyErpId) {
            throw new UserInputError('The order has no counterparty, so no approval can be asked');
        }
        const body = buildReservationTermBody(
            {
                ...row,
                requestUuid: row.uuid,
                counterpartyId: row.counterpartyId,
                counterpartyErpId: row.counterpartyErpId,
                counterpartyName: row.name ?? '',
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalReservationApprovalRequest)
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
