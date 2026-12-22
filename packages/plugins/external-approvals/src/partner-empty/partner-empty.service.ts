import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    PartnerDeactivationService,
    PartnerEmptyPort,
    unlinkLockKey,
    type EmptyEvaluation,
    type EmptyOptions,
} from '@mivend/plugin-partners';
import { ctxQuery, withAggregateLock } from 'shared';

import { partnerUrlFor } from '../request-links';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildPartnerEmptyBody,
    buildPartnerEmptyCloseBody,
    buildPartnerEmptyData,
    dataHash,
    dateNumber,
    emptyIdempotencyKey,
    nextEpisodeKey,
    partnerEmptyLockKey,
} from './partner-empty-body';
import { PartnerEmptyHangService, type PartnerRow } from './partner-empty-hang.service';
import { planEmptyPartner } from './partner-empty-rules';

interface TaskRow {
    id: number;
    businessKey: string;
    status: 'open' | 'closed';
    revision: number;
    bodyHash: string | null;
    pendingCloses: boolean;
    lastSentAt: Date | null;
    sendStatus: string;
}

const LATEST_SQL = `SELECT id, "businessKey", status, revision, "bodyHash", "pendingCloses", "lastSentAt", "sendStatus"
    FROM external_partner_empty_task WHERE "partnerUuid" = $1 ORDER BY id DESC LIMIT 1`;

// Decides under the partner's unlink lock (the one every link writer takes) and only queues the request to the task service.
@Injectable()
export class PartnerEmptyService implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly hang: PartnerEmptyHangService,
        private readonly deactivation: PartnerDeactivationService,
        private readonly port: PartnerEmptyPort,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onModuleInit(): void {
        this.port.register((ctx, partnerId, options) => this.evaluate(ctx, partnerId, options));
    }

    evaluate(
        ctx: RequestContext,
        partnerId: number,
        options: EmptyOptions,
    ): Promise<EmptyEvaluation> {
        return withAggregateLock(this.connection, ctx, unlinkLockKey(partnerId), async tx => {
            const partner = await this.hang.partner(tx, partnerId);
            if (!partner) return { decision: 'skipped', detail: 'partner-missing' };
            const mayHang =
                !partner.retired && partner.status === 'active' && partner.openLinks === 0;
            const facts = mayHang ? await this.hang.facts(tx, partner) : null;
            const plan = planEmptyPartner(partner, facts, options.allowTask);
            if (options.dryRun) return plan;
            if (plan.decision === 'task' && facts) {
                await this.openOrUpdate(tx, partner, facts);
            } else if (plan.decision !== 'skipped' || plan.detail === 'inactive') {
                if (plan.decision === 'deactivated')
                    await this.deactivation.retireEmpty(tx, partner.id);
                await this.closeOpen(tx, partner.uuid);
            }
            return plan;
        });
    }

    private latest(ctx: RequestContext, uuid: string): Promise<TaskRow | undefined> {
        return ctxQuery<TaskRow[]>(this.connection, ctx, LATEST_SQL, [uuid]).then(rows => rows[0]);
    }

    private async openOrUpdate(
        ctx: RequestContext,
        partner: PartnerRow,
        facts: NonNullable<Awaited<ReturnType<PartnerEmptyHangService['facts']>>>,
    ): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            partnerEmptyLockKey(partner.uuid),
            async tx => {
                const data = buildPartnerEmptyData({
                    partnerUuid: partner.uuid,
                    partnerNumber: partner.number,
                    partnerName: partner.name,
                    reason: partner.reason,
                    managerErpId: partner.managerErpId as string,
                    attached: facts,
                });
                const hash = dataHash(data);
                const day = new Date().toISOString().slice(0, 10);
                const today = dateNumber(day);
                const latest = await this.latest(tx, partner.uuid);
                if (latest?.status === 'open') {
                    if (latest.pendingCloses || latest.bodyHash === hash) return;
                    const revision = Math.max(today, latest.revision + 1);
                    await this.queue(
                        tx,
                        latest.id,
                        latest.businessKey,
                        revision,
                        hash,
                        data,
                        false,
                        partnerUrlFor(this.options.managerPublicUrl, partner.id),
                    );
                    return;
                }
                const key = latest ? nextEpisodeKey(partner.uuid, day) : partner.uuid;
                const [exists] = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    tx,
                    `SELECT id FROM external_partner_empty_task WHERE "businessKey" = $1 LIMIT 1`,
                    [key],
                );
                if (exists) return;
                await ctxQuery(
                    this.connection,
                    tx,
                    `INSERT INTO external_partner_empty_task (uuid, "partnerUuid", "businessKey", status, revision, "sendStatus", "nextRetryAt")
                 VALUES (gen_random_uuid(), $1, $2, 'open', 0, 'idle', NULL)`,
                    [partner.uuid, key],
                );
                const created = await this.latest(tx, partner.uuid);
                if (created)
                    await this.queue(
                        tx,
                        created.id,
                        key,
                        today,
                        hash,
                        data,
                        false,
                        partnerUrlFor(this.options.managerPublicUrl, partner.id),
                    );
            },
        );
    }

    // The source ends an open task: one Work never received is closed here, a known one gets a closing revision.
    private closeOpen(ctx: RequestContext, uuid: string): Promise<void> {
        return withAggregateLock(this.connection, ctx, partnerEmptyLockKey(uuid), async tx => {
            const latest = await this.latest(tx, uuid);
            if (!latest || latest.status !== 'open' || latest.pendingCloses) return;
            if (latest.lastSentAt === null && latest.sendStatus !== 'sent') {
                await ctxQuery(
                    this.connection,
                    tx,
                    `UPDATE external_partner_empty_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                        "sendStatus" = 'idle', "pendingBody" = NULL, "nextRetryAt" = NULL, "updatedAt" = now() WHERE id = $1`,
                    [latest.id],
                );
                return;
            }
            const revision = Math.max(
                dateNumber(new Date().toISOString().slice(0, 10)),
                latest.revision + 1,
            );
            await this.queue(tx, latest.id, latest.businessKey, revision, null, null, true);
        });
    }

    private async queue(
        ctx: RequestContext,
        id: number,
        businessKey: string,
        revision: number,
        hash: string | null,
        data: Record<string, unknown> | null,
        closes: boolean,
        partnerUrl?: string,
    ): Promise<void> {
        const sourceId = this.options.sourceId ?? DEFAULT_SOURCE_ID;
        const body =
            closes || !data
                ? buildPartnerEmptyCloseBody({ sourceId, businessKey, revision })
                : buildPartnerEmptyBody({ sourceId, businessKey, revision, data, partnerUrl });
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_partner_empty_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = $4,
                "bodyHash" = COALESCE($5, "bodyHash"), "idempotencyKey" = $6, "sendStatus" = 'queued', "nextRetryAt" = now(),
                "retryCount" = 0, "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now()
              WHERE id = $1`,
            [id, revision, body, closes, hash, emptyIdempotencyKey(businessKey, revision)],
        );
    }
}
