import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { reviewIdempotencyKey } from '../plan-review/plan-review-body';
import { isRejectedBodyStatus } from '../response-mapping';
import {
    buildBlockedBody,
    buildContractTermCloseBody,
    buildExpiryBody,
    contractTermKey,
    type ContractTermBody,
    type ContractTermKind,
} from './contract-term-body';
import type { ContractTermContract } from './contract-term-facts.service';
import type { TermTaskState } from './contract-term-plan';
import type { WantedTask } from './contract-term-state';

export interface TermTaskRow extends TermTaskState {
    id: number;
    kind: ContractTermKind;
    businessKey: string;
    revision: number;
    ownerErpId: string;
    lastSentAt: Date | null;
}

export interface QueuedTask {
    open: TermTaskRow | null;
    contract: ContractTermContract;
    wanted: WantedTask;
    ownerErpId: string;
    sourceId: string;
    managerPublicUrl?: string;
}

type StoredRow = Omit<TermTaskRow, 'rejected' | 'untried' | 'failedForMs'> & {
    httpStatus: number | null;
    retryCount: number;
    failedForMs: string | number;
};

const COLUMNS = `id, kind, "businessKey", revision, "ownerErpId", "lastSentAt", status, "closedOutcome",
    to_char("endDate", 'YYYY-MM-DD') AS "endDate", "contentKey", "sendStatus", "pendingCloses", "plannerRequeues",
    "httpStatus", "retryCount", (extract(epoch FROM now() - "updatedAt") * 1000)::bigint AS "failedForMs"`;

const RESEND = `"sendStatus" = 'queued', "nextRetryAt" = now(), "retryCount" = 0, "firstFailedAt" = NULL,
    "updatedAt" = now()`;

// Rows of the term task outbox; every call runs under the contract's task lock.
@Injectable()
export class ContractTermTaskStore {
    constructor(private readonly connection: TransactionalConnection) {}

    openTask(
        ctx: RequestContext,
        uuid: string,
        kind: ContractTermKind,
    ): Promise<TermTaskRow | null> {
        return this.one(ctx, `"contractUuid" = $1 AND kind = $2 AND status = 'open'`, [uuid, kind]);
    }

    latestOfTerm(
        ctx: RequestContext,
        uuid: string,
        kind: ContractTermKind,
        endDate: string,
    ): Promise<TermTaskRow | null> {
        return this.one(ctx, `"contractUuid" = $1 AND kind = $2 AND "endDate" = $3::date`, [
            uuid,
            kind,
            endDate,
        ]);
    }

    async requeue(ctx: RequestContext, id: number): Promise<void> {
        await this.run(
            ctx,
            `UPDATE external_contract_term_task SET ${RESEND}, "plannerRequeues" = "plannerRequeues" + 1
              WHERE id = $1`,
            [id],
        );
    }

    // A task Work never received is closed here (nothing queued); one it knows gets a closing revision.
    async close(ctx: RequestContext, task: TermTaskRow, sourceId: string): Promise<boolean> {
        if (task.lastSentAt === null) {
            await this.run(
                ctx,
                `UPDATE external_contract_term_task SET status = 'closed', "closedOutcome" = 'auto-closed',
                    "sendStatus" = 'idle', "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL,
                    "updatedAt" = now() WHERE id = $1 AND "sendStatus" <> 'sent'`,
                [task.id],
            );
            return false;
        }
        const revision = task.revision + 1;
        const body = buildContractTermCloseBody(task.kind, {
            sourceId,
            businessKey: task.businessKey,
            revision,
            ownerErpId: task.ownerErpId,
        });
        await this.revise(ctx, task.id, body, task.contentKey, true);
        return true;
    }

    async queue(ctx: RequestContext, input: QueuedTask): Promise<void> {
        const { open, contract, wanted, ownerErpId, sourceId, managerPublicUrl } = input;
        const businessKey =
            open?.businessKey ??
            contractTermKey(
                wanted.kind,
                contract.contractUuid,
                wanted.endDate,
                await this.earlier(ctx, contract.contractUuid, wanted),
            );
        const revision = (open?.revision ?? 0) + 1;
        const head = { sourceId, businessKey, revision, ownerErpId };
        const body =
            wanted.kind === 'contract.expiry'
                ? buildExpiryBody(head, managerPublicUrl, contract, wanted.state)
                : buildBlockedBody(
                      head,
                      managerPublicUrl,
                      contract,
                      wanted.endDate,
                      wanted.reasons,
                  );
        if (open) return this.revise(ctx, open.id, body, wanted.contentKey, false);
        await this.run(
            ctx,
            `INSERT INTO external_contract_term_task
                (uuid, "contractUuid", "contractId", kind, "endDate", "ownerErpId", "businessKey", "contentKey",
                 status, revision, "pendingBody", "pendingCloses", "idempotencyKey", "sendStatus", "nextRetryAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, 'open', 1, $8, false, $9, 'queued', now())`,
            [
                contract.contractUuid,
                contract.contractId,
                wanted.kind,
                wanted.endDate,
                ownerErpId,
                businessKey,
                wanted.contentKey,
                body,
                reviewIdempotencyKey(businessKey, 1),
            ],
        );
    }

    private async revise(
        ctx: RequestContext,
        id: number,
        body: ContractTermBody,
        contentKey: string,
        closes: boolean,
    ): Promise<void> {
        await this.run(
            ctx,
            `UPDATE external_contract_term_task SET revision = $2, "pendingBody" = $3, "pendingCloses" = $4,
                "idempotencyKey" = $5, "contentKey" = $6, "lastError" = NULL, "httpStatus" = NULL, ${RESEND}
              WHERE id = $1`,
            [
                id,
                body.revision,
                body,
                closes,
                reviewIdempotencyKey(body.businessKey, body.revision),
                contentKey,
            ],
        );
    }

    private async earlier(ctx: RequestContext, uuid: string, wanted: WantedTask): Promise<number> {
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM external_contract_term_task
              WHERE "contractUuid" = $1 AND kind = $2 AND "endDate" = $3::date`,
            [uuid, wanted.kind, wanted.endDate],
        );
        return n;
    }

    private async one(
        ctx: RequestContext,
        where: string,
        params: unknown[],
    ): Promise<TermTaskRow | null> {
        const [row] = await ctxQuery<StoredRow[]>(
            this.connection,
            ctx,
            `SELECT ${COLUMNS} FROM external_contract_term_task WHERE ${where} ORDER BY id DESC LIMIT 1`,
            params,
        );
        if (!row) return null;
        return {
            ...row,
            rejected: isRejectedBodyStatus(row.httpStatus),
            untried:
                row.sendStatus === 'queued' &&
                row.lastSentAt === null &&
                row.retryCount === 0 &&
                row.plannerRequeues === 0,
            failedForMs: Number(row.failedForMs),
        };
    }

    private async run(ctx: RequestContext, sql: string, params: unknown[]): Promise<void> {
        await ctxQuery(this.connection, ctx, sql, params);
    }
}
