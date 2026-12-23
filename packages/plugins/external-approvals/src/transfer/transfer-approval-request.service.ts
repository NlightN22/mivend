import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { TransferRequestPort } from '@mivend/plugin-territories';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalTransferApprovalRequest } from '../entities/external-transfer-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildProductTransferRequestBody, buildTransferRequestBody } from './transfer-request-body';
import type { TransferFacts } from './transfer-request-body';

interface FactsRow {
    id: number;
    uuid: string;
    version: number;
    number: string;
    status: string;
    counterparties: Array<{ erpId: string; name: string; counterpartyId?: number }>;
    kind: string;
    productCount: number | null;
    products: Array<{ erpId: string | null; name: string }> | null;
    affectedCustomers: number | null;
    reason: string;
    effectiveDate: string;
    initiatorErpId: string | null;
    receivingHeadErpId: string | null;
    fromId: number;
    fromUuid: string;
    fromName: string;
    toUuid: string;
    toName: string;
}

const COUNTERPARTIES_SQL = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('erpId', e.v->>'erpId', 'name', e.v->>'name',
        'counterpartyId', c.id) ORDER BY e.n), '[]'::jsonb)
    FROM jsonb_array_elements(r.counterparties) WITH ORDINALITY e(v, n)
    LEFT JOIN counterparty c ON c."erpId" = e.v->>'erpId')`;

const FACTS_SQL = `SELECT r.id, r.uuid, r.version, r.number, r.status, ${COUNTERPARTIES_SQL} AS counterparties, r.reason, r.kind,
        jsonb_array_length(r."productMove"->'productIds') AS "productCount",
        r."productMove"->'products' AS products,
        (r."productMove"->>'affectedCustomers')::int AS "affectedCustomers",
        r."effectiveDate"::text AS "effectiveDate", r."initiatorErpId", r."receivingHeadErpId",
        f.id AS "fromId", f.uuid AS "fromUuid", f.name AS "fromName", t.uuid AS "toUuid", t.name AS "toName"
    FROM territory_transfer_request r
    JOIN territory f ON f.id = r."fromTerritoryId" JOIN territory t ON t.id = r."toTerritoryId"
    WHERE r.id = $1`;

// Writes the outbox row inside the submit or cancel transaction; the sender task does the HTTP calls later.
@Injectable()
export class TransferApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: TransferRequestPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({
            enqueue: (ctx, id) => this.enqueue(ctx, id),
            cancel: (ctx, id) => this.cancel(ctx, id),
        });
    }

    // One row per transfer version: a repeat of the same submit is a no-op.
    async enqueue(ctx: RequestContext, transferId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [transferId]);
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The transfer request is not submitted');
        }
        if (!row.initiatorErpId || !row.receivingHeadErpId) {
            throw new UserInputError('The transfer request has no ERP ids of its participants');
        }
        const facts: TransferFacts = {
            transferId: row.id,
            transferUuid: row.uuid,
            version: row.version,
            number: row.number,
            fromTerritory: { uuid: row.fromUuid, name: row.fromName },
            toTerritory: { uuid: row.toUuid, name: row.toName },
            counterparties: row.counterparties,
            reason: row.reason,
            effectiveDate: row.effectiveDate,
            initiatorErpId: row.initiatorErpId,
            receivingHeadErpId: row.receivingHeadErpId,
            territoryId: row.fromId,
        };
        const options = {
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            managerPublicUrl: this.options.managerPublicUrl,
        };
        const body =
            row.kind === 'product'
                ? buildProductTransferRequestBody(
                      {
                          ...facts,
                          products: {
                              count: row.productCount ?? 0,
                              items: row.products ?? [],
                              affectedCustomers: row.affectedCustomers ?? 0,
                          },
                      },
                      options,
                  )
                : buildTransferRequestBody(facts, options);
        await this.connection
            .getRepository(ctx, ExternalTransferApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                transferId: row.id,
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

    // A request that never left is closed here; one the service may know is cancelled by the sender.
    async cancel(ctx: RequestContext, transferId: number): Promise<void> {
        const closed = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `WITH upd AS (UPDATE external_transfer_approval_request
                SET status = 'completed', outcome = 'cancelled', "completedAt" = now(), "updatedAt" = now()
              WHERE "transferId" = $1 AND status = 'queued' AND "approvalId" IS NULL
                AND "firstFailedAt" IS NULL AND "retryCount" = 0 RETURNING id) SELECT id FROM upd`,
            [transferId],
        );
        if (closed.length > 0) return;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_transfer_approval_request
                SET "cancelRequestedAt" = now(), "cancelKey" = $2, "cancelNextAt" = now(), "updatedAt" = now()
              WHERE "transferId" = $1 AND status <> 'completed' AND "cancelRequestedAt" IS NULL`,
            [transferId, randomUUID()],
        );
    }
}
