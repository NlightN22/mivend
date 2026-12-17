import { Injectable } from '@nestjs/common';
import { EventBus, Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateSettlementConfirmedEvent } from './rebate-settlement-confirmed.event';

import { loadAcceptanceGate, type AcceptanceGate } from './rebate-acceptance-gate';
import { RebateAccrualService, type AccrualOutcome } from './rebate-accrual.service';
import { RebateSettlementService } from './rebate-settlement.service';

const BATCH = 100;

interface Participation {
    uuid: string;
    programUuid: string;
}

// A participation waiting for the acceptance of its terms counts as skipped and in `termsNotAccepted`.
export type AccrualRunResult = Record<
    Exclude<AccrualOutcome, 'terms-not-accepted'> | 'failed' | 'termsNotAccepted',
    number
>;

function count(result: AccrualRunResult, outcome: AccrualOutcome | 'failed'): void {
    if (outcome === 'terms-not-accepted') {
        result.skipped += 1;
        result.termsNotAccepted += 1;
    } else result[outcome] += 1;
}

// Accrues every active agreement and program participation whose period has started; one failure never stops the others.
@Injectable()
export class RebateAccrualRunService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accrual: RebateAccrualService,
        private readonly settlements: RebateSettlementService,
        private readonly eventBus: EventBus,
    ) {}

    async run(ctx: RequestContext, today: string): Promise<AccrualRunResult> {
        const result: AccrualRunResult = {
            accrued: 0,
            reversed: 0,
            unchanged: 0,
            unknown: 0,
            skipped: 0,
            termsNotAccepted: 0,
            failed: 0,
        };
        await this.eachRow<{ uuid: string }>(
            ctx,
            `SELECT id, uuid FROM rebate_agreement
              WHERE status = 'active' AND "periodFrom" <= $1::date AND id > $2 ORDER BY id LIMIT ${BATCH}`,
            [today],
            async row => {
                count(
                    result,
                    await this.accrue(`agreement ${row.uuid}`, () =>
                        this.accrual.accrue(ctx, row.uuid, today),
                    ),
                );
            },
        );
        const gates = new Map<string, AcceptanceGate>();
        await this.eachRow<Participation>(
            ctx,
            `SELECT x.id, x.uuid, x."programUuid" FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE p.status = 'active' AND p."periodFrom" <= $1::date AND x.id > $2 ORDER BY x.id LIMIT ${BATCH}`,
            [today],
            async row => {
                count(
                    result,
                    await this.accrue(`participation ${row.uuid}`, async () =>
                        this.accrual.accrueParticipation(
                            ctx,
                            row.programUuid,
                            row.uuid,
                            today,
                            await this.gateOf(ctx, gates, row.programUuid),
                        ),
                    ),
                );
            },
        );
        return result;
    }

    // Settles every period that has ended; a repeat run creates nothing because a period is unique per agreement or participation.
    async settleAll(ctx: RequestContext, today: string): Promise<number> {
        let created = 0;
        await this.eachRow<{ uuid: string }>(
            ctx,
            `SELECT id, uuid FROM rebate_agreement
              WHERE status IN ('active', 'suspended', 'ended') AND id > $1 ORDER BY id LIMIT ${BATCH}`,
            [],
            async row => {
                created += (await this.settlements.settleDue(ctx, row.uuid, today)).length;
            },
        );
        const gates = new Map<string, AcceptanceGate>();
        await this.eachRow<Participation>(
            ctx,
            `SELECT x.id, x.uuid, x."programUuid" FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE p.status IN ('active', 'suspended', 'ended') AND x.id > $1 ORDER BY x.id LIMIT ${BATCH}`,
            [],
            async row => {
                created += (
                    await this.settlements.settleParticipationDue(
                        ctx,
                        row.programUuid,
                        row.uuid,
                        today,
                        await this.gateOf(ctx, gates, row.programUuid),
                    )
                ).length;
            },
        );
        await this.republishUnsent(ctx);
        return created;
    }

    // One read of the acceptances per program and pass.
    private async gateOf(
        ctx: RequestContext,
        cache: Map<string, AcceptanceGate>,
        programUuid: string,
    ): Promise<AcceptanceGate> {
        const known = cache.get(programUuid);
        if (known) return known;
        const gate = await loadAcceptanceGate(this.connection, ctx, programUuid);
        cache.set(programUuid, gate);
        return gate;
    }

    // Keyset walk over the ids; the id is always the last parameter of the query.
    private async eachRow<T>(
        ctx: RequestContext,
        sql: string,
        params: unknown[],
        work: (row: T) => Promise<unknown>,
    ): Promise<void> {
        let afterId = 0;
        for (;;) {
            const batch = await ctxQuery<Array<T & { id: number }>>(this.connection, ctx, sql, [
                ...params,
                afterId,
            ]);
            for (const row of batch) {
                await work(row);
                afterId = row.id;
            }
            if (batch.length < BATCH) return;
        }
    }

    // A confirmed settlement whose event was lost is still not_sent; the builder is idempotent. The whole set is walked, because
    // the ERP answers whenever it does and unanswered ones must not shadow the rest.
    private async republishUnsent(ctx: RequestContext): Promise<void> {
        await this.eachRow<{ uuid: string }>(
            ctx,
            `SELECT id, uuid FROM rebate_settlement WHERE status = 'confirmed' AND "erpTransferStatus" = 'not_sent'
                AND amount + "adjustmentAmount" <> 0 AND "reviewedAt" < now() - interval '1 hour' AND id > $1
              ORDER BY id LIMIT ${BATCH}`,
            [],
            row => this.eventBus.publish(new RebateSettlementConfirmedEvent(ctx, row.uuid)),
        );
    }

    private async accrue(
        subject: string,
        work: () => Promise<AccrualOutcome>,
    ): Promise<AccrualOutcome | 'failed'> {
        try {
            return await work();
        } catch (error) {
            Logger.error(
                `Rebate accrual of ${subject} failed: ${error instanceof Error ? error.message : String(error)}`,
                'Rebate',
            );
            return 'failed';
        }
    }
}
