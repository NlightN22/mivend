import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import { ctxQuery, ctxQueryBounded, localIsoDay, withAggregateLock } from 'shared';

import { planReview, type ReviewTaskState } from '../plan-review/plan-review-plan';
import { isRejectedBodyStatus } from '../response-mapping';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import {
    buildSignedCopyNoticeBody,
    buildSignedCopyNoticeCloseBody,
    noticeIdempotencyKey,
    SIGNED_COPY_NOTICE_KIND,
    signedCopyNoticeKey,
    signedCopyNoticeLockKey,
    unconfirmedRegisterUrl,
} from './signed-copy-notice-body';
import { SignedCopyNoticeFactsService } from './signed-copy-notice-facts.service';

interface TaskRow extends Omit<ReviewTaskState, 'rejected'> {
    httpStatus: number | null;
    retryCount: number;
    id: number;
    revision: number;
    lastSentAt: Date | null;
}

const LATEST_SQL = `SELECT id, status, "ownerErpId", "sendStatus", "pendingCloses", revision, "lastSentAt",
    "httpStatus", "plannerRequeues", "retryCount", (extract(epoch FROM now() - "updatedAt") * 1000)::bigint AS "failedForMs"
    FROM external_signed_copy_notice_task WHERE "businessKey" = $1`;

// One reminder per (recipient, block date): opened while the window is open and contracts are left, closed otherwise.
@Injectable()
export class SignedCopyNoticePlannerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: SignedCopyNoticeFactsService,
        private readonly settings: NotificationTypeSettingService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(
        today: string = localIsoDay(),
    ): Promise<{ pairs: number; queued: number; skipped?: boolean }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        if (!(await this.settings.isEnabled(ctx, SIGNED_COPY_NOTICE_KIND))) {
            return { pairs: 0, queued: 0, skipped: true };
        }
        if (!unconfirmedRegisterUrl(this.options.managerPublicUrl)) {
            Logger.error(
                'Signed-copy reminders are not planned: MANAGER_PUBLIC_URL is missing or not https, and Work refuses the task without its register link',
                loggerCtx,
            );
            return { pairs: 0, queued: 0, skipped: true };
        }
        const windows = await this.facts.openWindows(ctx, today);
        const counts = new Map(
            (await this.facts.countPerRecipient(ctx)).map(r => [r.ownerErpId, r.contracts]),
        );
        const pairs = new Map<string, { ownerErpId: string; blockFrom: string }>();
        for (const blockFrom of windows) {
            for (const ownerErpId of counts.keys()) {
                pairs.set(signedCopyNoticeKey(ownerErpId, blockFrom), { ownerErpId, blockFrom });
            }
        }
        for (const open of await this.facts.openPairs(ctx)) {
            pairs.set(signedCopyNoticeKey(open.ownerErpId, open.blockFrom), open);
        }
        let queued = 0;
        const failures: string[] = [];
        for (const { ownerErpId, blockFrom } of pairs.values()) {
            const contracts = windows.includes(blockFrom) ? (counts.get(ownerErpId) ?? 0) : 0;
            try {
                if (await this.reconcile(ctx, ownerErpId, blockFrom, contracts)) queued += 1;
            } catch (error) {
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(`Signed-copy notice failed for ${ownerErpId}: ${text}`, loggerCtx);
                failures.push(ownerErpId);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Signed-copy notice planning failed for ${failures.length} pair(s)`);
        }
        return { pairs: pairs.size, queued };
    }

    private reconcile(
        ctx: RequestContext,
        ownerErpId: string,
        blockFrom: string,
        contracts: number,
    ): Promise<boolean> {
        const businessKey = signedCopyNoticeKey(ownerErpId, blockFrom);
        return withAggregateLock(
            this.connection,
            ctx,
            signedCopyNoticeLockKey(businessKey),
            async txCtx => {
                const [latest] = await ctxQueryBounded<TaskRow>(
                    this.connection,
                    txCtx,
                    LATEST_SQL,
                    [businessKey],
                    1,
                );
                const decision = planReview(
                    latest
                        ? {
                              ...latest,
                              rejected: isRejectedBodyStatus(latest.httpStatus),
                              untried:
                                  latest.sendStatus === 'queued' &&
                                  latest.lastSentAt === null &&
                                  latest.retryCount === 0 &&
                                  latest.plannerRequeues === 0,
                              failedForMs: Number(latest.failedForMs),
                          }
                        : null,
                    contracts > 0,
                    ownerErpId,
                );
                if (decision.kind === 'skip') return false;
                if (decision.kind === 'requeue') return this.requeue(txCtx, latest.id);
                if (decision.kind === 'close') return this.close(txCtx, latest, businessKey);
                return this.open(txCtx, { ownerErpId, blockFrom, businessKey, contracts });
            },
        );
    }

    private async requeue(ctx: RequestContext, id: number): Promise<boolean> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_signed_copy_notice_task SET "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
                "firstFailedAt" = NULL, "plannerRequeues" = "plannerRequeues" + 1, "updatedAt" = now() WHERE id = $1`,
            [id],
        );
        return true;
    }

    // A reminder Work never received is closed here; one it knows gets a closing revision.
    private async close(
        ctx: RequestContext,
        latest: TaskRow,
        businessKey: string,
    ): Promise<boolean> {
        if (latest.lastSentAt === null) {
            await ctxQuery(
                this.connection,
                ctx,
                `UPDATE external_signed_copy_notice_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                    "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                    "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
                [latest.id],
            );
            return false;
        }
        const revision = latest.revision + 1;
        const body = buildSignedCopyNoticeCloseBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey,
            revision,
            ownerErpId: latest.ownerErpId,
        });
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE external_signed_copy_notice_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = true,
                "idempotencyKey" = $4, "sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0,
                "firstFailedAt" = NULL, "lastError" = NULL, "httpStatus" = NULL, "updatedAt" = now() WHERE id = $1`,
            [latest.id, revision, body, noticeIdempotencyKey(businessKey, revision)],
        );
        return true;
    }

    private async open(
        ctx: RequestContext,
        input: { ownerErpId: string; blockFrom: string; businessKey: string; contracts: number },
    ): Promise<boolean> {
        const body = buildSignedCopyNoticeBody({
            sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
            businessKey: input.businessKey,
            revision: 1,
            ownerErpId: input.ownerErpId,
            blockFrom: input.blockFrom,
            contractCount: input.contracts,
            managerPublicUrl: this.options.managerPublicUrl,
        });
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO external_signed_copy_notice_task
                (uuid, "ownerErpId", "blockFrom", "businessKey", status, revision, "pendingBody",
                 "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, 'open', 1, $4, false, $5, 'queued', now())`,
            [
                input.ownerErpId,
                input.blockFrom,
                input.businessKey,
                body,
                noticeIdempotencyKey(input.businessKey, 1),
            ],
        );
        return true;
    }
}
