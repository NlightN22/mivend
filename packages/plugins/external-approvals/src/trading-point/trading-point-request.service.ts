import { Inject, Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { TradingPointDecisionService } from '@mivend/plugin-counterparty';
import { NotificationSender } from '@mivend/plugin-notification';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalTradingPointApprovalRequest } from '../entities/external-trading-point-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildTradingPointBody, changedFields } from './trading-point-request-body';
import type { PointValues, ProposedValues } from './trading-point-request-body';

export const TRADING_POINT_NOTIFICATION_TYPE = 'trading-point-change';

const BATCH_SIZE = 20;

interface FactsRow {
    changeId: number;
    changeUuid: string;
    payload: string;
    requestedByUserId: string | null;
    initiatorName: string | null;
    pointUuid: string;
    name: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    workingHours: string | null;
    contactName: string | null;
    contactPhone: string | null;
    counterpartyId: number;
    counterpartyErpId: string;
    counterpartyName: string;
    managerErpId: string | null;
    assignedManagerId: string | null;
}

const UNREQUESTED_SQL = `SELECT ch.id AS "changeId", ch.uuid AS "changeUuid", ch.payload, ch."requestedByUserId",
        NULLIF(TRIM(CONCAT(cu."firstName", ' ', cu."lastName")), '') AS "initiatorName",
        p.uuid AS "pointUuid", p.name, p.address, p.latitude, p.longitude, p."workingHours",
        k.name AS "contactName", k.phone AS "contactPhone",
        c.id AS "counterpartyId", c."erpId" AS "counterpartyErpId",
        COALESCE(NULLIF(c."shortName", ''), c."legalName") AS "counterpartyName",
        c."managerErpId", c."assignedManagerId"
    FROM trading_point_change ch
    JOIN trading_point p ON p.id::varchar = ch."tradingPointId"
    JOIN counterparty c ON c.id::varchar = ch."counterpartyId"
    LEFT JOIN customer cu ON cu."userId"::varchar = ch."requestedByUserId" AND cu."deletedAt" IS NULL
    LEFT JOIN LATERAL (SELECT name, phone FROM contact_person
        WHERE "tradingPointId" = p.id AND "isPrimary" ORDER BY id LIMIT 1) k ON true
    WHERE ch.status = 'pending'
      AND NOT EXISTS (SELECT 1 FROM external_trading_point_approval_request r WHERE r."changeId" = ch.id)
    ORDER BY ch.id LIMIT ${BATCH_SIZE}`;

// The sweep is the only writer of new rows, so changes already pending before the release are sent too.
@Injectable()
export class TradingPointApprovalRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly decisions: TradingPointDecisionService,
        private readonly notifications: NotificationSender,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async sweep(ctx: RequestContext): Promise<{ queued: number }> {
        await this.requeueFailed(ctx);
        await this.endUnsent(ctx);
        const rows = await ctxQuery<FactsRow[]>(this.connection, ctx, UNREQUESTED_SQL, []);
        let queued = 0;
        for (const row of rows) {
            try {
                if (await this.enqueue(ctx, row)) queued += 1;
            } catch (error) {
                Logger.error(
                    `Trading point change ${row.changeId} not queued: ${String(error)}`,
                    loggerCtx,
                );
            }
        }
        return { queued };
    }

    private async enqueue(ctx: RequestContext, row: FactsRow): Promise<boolean> {
        const current: PointValues = row;
        const changes = changedFields(current, JSON.parse(row.payload) as ProposedValues);
        if (changes.length === 0) {
            await this.decisions.decide(ctx, { changeId: row.changeId, approved: true });
            return false;
        }
        const body = buildTradingPointBody(
            {
                changeUuid: row.changeUuid,
                initiator: { id: row.requestedByUserId ?? 'unknown', name: row.initiatorName },
                managerErpId: row.managerErpId,
                point: { id: row.pointUuid, name: row.name },
                client: {
                    id: row.counterpartyId,
                    erpId: row.counterpartyErpId,
                    name: row.counterpartyName,
                },
                changes,
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        return this.connection.withTransaction(ctx, async txCtx => {
            const result = await this.connection
                .getRepository(txCtx, ExternalTradingPointApprovalRequest)
                .createQueryBuilder()
                .insert()
                .values({
                    uuid: randomUUID(),
                    changeId: row.changeId,
                    documentUuid: row.changeUuid,
                    requestBody: body as never,
                    idempotencyKey: randomUUID(),
                    status: 'queued',
                    nextRetryAt: new Date(),
                })
                .orIgnore()
                .execute();
            if (!Array.isArray(result.raw) || result.raw.length === 0) return false;
            await this.notify(txCtx, row);
            return true;
        });
    }

    // Names go only to the assigned manager: a broadcast is not limited by counterparty scope.
    private async notify(ctx: RequestContext, row: FactsRow): Promise<void> {
        const to = row.assignedManagerId;
        await this.notifications.send(ctx, {
            recipientType: to ? 'administrator' : 'administrator-broadcast',
            recipientId: to,
            kind: 'info',
            sourceType: TRADING_POINT_NOTIFICATION_TYPE,
            sourceId: String(row.changeId),
            title: 'Trading point change awaits a decision',
            message: to
                ? `${row.counterpartyName}: ${row.name}. The request is sent for approval.`
                : 'A client without an assigned manager asked to change a trading point.',
        });
    }

    // A refused send keeps the customer's change pending and is tried again as a new request.
    private async requeueFailed(ctx: RequestContext): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_trading_point_approval_request r
                SET status = 'queued', "idempotencyKey" = gen_random_uuid(), "retryCount" = 0,
                    "firstFailedAt" = NULL, "nextRetryAt" = now(), "updatedAt" = now()
               FROM trading_point_change ch
              WHERE ch.id = r."changeId" AND ch.status = 'pending'
                AND r.status = 'failed' AND r."updatedAt" < now() - interval '1 hour'`,
            [],
        );
    }

    // Ends locally only what never reached the service; an unknown send outcome is resent, then cancelled.
    private async endUnsent(ctx: RequestContext): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_trading_point_approval_request r
                SET status = 'completed', outcome = 'cancelled', "completedAt" = now(),
                    "nextRetryAt" = NULL, "updatedAt" = now()
               FROM trading_point_change ch
              WHERE ch.id = r."changeId" AND ch.status <> 'pending'
                AND r."approvalId" IS NULL
                AND (r.status = 'failed' OR (r.status = 'queued' AND r."retryCount" = 0))`,
            [],
        );
    }
}
