import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    ContractCommitment,
    Contract,
    ContractCommitmentConsumptionService,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildNonFulfilmentBody, nonFulfilmentLockKey } from './non-fulfilment-body';
import { NonFulfilmentFactsService } from './non-fulfilment-facts.service';
import type { NonFulfilmentCandidate } from './non-fulfilment-facts.service';

// One outbox row per commitment and period, written under the commitment lock; the sender calls Work later.
@Injectable()
export class NonFulfilmentPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: NonFulfilmentFactsService,
        private readonly consumption: ContractCommitmentConsumptionService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(now = new Date()): Promise<{ candidates: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const today = localIsoDay(now);
        const candidates = await this.facts.unfiled(ctx, today);
        let queued = 0;
        let failed = 0;
        for (const { commitmentUuid } of candidates) {
            try {
                if (await this.file(ctx, today, commitmentUuid)) queued += 1;
            } catch (error) {
                failed += 1;
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(
                    `Non-fulfilment request failed for ${commitmentUuid}: ${text}`,
                    loggerCtx,
                );
            }
        }
        if (failed > 0)
            throw new Error(`Non-fulfilment planning failed for ${failed} commitment(s)`);
        return { candidates: candidates.length, queued };
    }

    private file(ctx: RequestContext, today: string, uuid: string): Promise<boolean> {
        return withAggregateLock(this.connection, ctx, nonFulfilmentLockKey(uuid), async txCtx => {
            const facts = await this.facts.unfiledOf(txCtx, today, uuid);
            if (!facts || !(await this.stillBelowTarget(txCtx, facts))) return false;
            const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                this.connection,
                txCtx,
                `SELECT count(*)::int AS n FROM external_commitment_non_fulfilment_request WHERE "documentUuid" = $1`,
                [uuid],
            );
            const body = buildNonFulfilmentBody(facts, n + 1, {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            });
            if (!body) {
                if (!this.warned.has(uuid)) {
                    this.warned.add(uuid);
                    Logger.warn(
                        `Commitment ${uuid}: no initiator, partner, digit number or public URL for a non-fulfilment request`,
                        loggerCtx,
                    );
                }
                return false;
            }
            const inserted = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `INSERT INTO external_commitment_non_fulfilment_request
                    (uuid, "documentUuid", "periodEnd", "documentVersion", "requestBody", "idempotencyKey", status, "nextRetryAt")
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'queued', now())
                 ON CONFLICT ("documentUuid", "periodEnd") DO NOTHING RETURNING id`,
                [uuid, facts.periodEnd, n + 1, body, randomUUID()],
            );
            return inserted.length > 0;
        });
    }

    // The same calculation the tracking uses, over the whole period; a source that cannot answer files nothing this tick.
    private async stillBelowTarget(
        ctx: RequestContext,
        facts: NonFulfilmentCandidate,
    ): Promise<boolean> {
        const commitment = Object.assign(new ContractCommitment(), {
            id: facts.commitmentId,
            uuid: facts.commitmentUuid,
            kind: facts.kind,
            scope: facts.scope,
            target: facts.target,
            brandManufacturerId: facts.brandManufacturerId,
            productCategoryId: facts.productCategoryId,
            validFrom: facts.commitmentFrom,
            validTo: facts.commitmentTo,
        });
        const contract = Object.assign(new Contract(), {
            erpId: facts.contractErpId,
            organizationId: facts.organizationId,
            currency: facts.currency,
            validFrom: facts.contractFrom,
            validTo: facts.contractTo,
        });
        const computed = await this.consumption.compute(ctx, [
            { commitment, contract, counterpartyErpId: facts.counterpartyErpId },
        ]);
        const own = computed.get(String(facts.commitmentId));
        if (own?.state !== 'OK' || own.consumed === undefined) return false;
        facts.consumed = own.consumed;
        return Number(own.consumed) < Number(facts.target);
    }
}
