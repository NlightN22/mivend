import { Injectable, OnModuleInit } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractDependentRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateAccrualService } from '../rebate-accrual.service';
import { rebateLockKey } from '../rebate-basis';
import { RebateFactPort } from '../rebate-fact-source';
import {
    contractEndSql,
    countedUntil,
    liveContractSql,
    recordContractEnds,
} from './rebate-contract-cuts';

const BATCH = 200;

// Another covered contract that is live on the day.
const OTHER_LIVE = `SELECT 1 FROM rebate_agreement_contract o JOIN contract k ON k.id = o."contractId"
    WHERE o."agreementUuid" = a.uuid AND o."contractId" <> $1 AND ${liveContractSql('k', '$2::date')}`;

const EXPIRED = `status IN ('active', 'suspended') AND "periodTo" < $2`;

const COVERED = `SELECT 1 FROM rebate_agreement_contract c JOIN contract k ON k.id = c."contractId"
    WHERE c."agreementUuid" = a.uuid`;

// Running agreements whose every covered contract has ended.
const UNCOVERED = `status IN ('active', 'suspended') AND EXISTS (${COVERED})
    AND NOT EXISTS (${COVERED} AND ${liveContractSql('k', '$2::date')})`;

// Agreements past their period or left without a live covered contract are ended here (docs/rebate.md).
@Injectable()
export class RebateContractDependent implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: ContractDependentRegistry,
        private readonly accrual: RebateAccrualService,
        private readonly facts: RebateFactPort,
    ) {}

    onModuleInit(): void {
        this.facts.useContractCuts((ctx, uuid) => countedUntil(this.connection, ctx, uuid));
        this.registry.register({
            reason: 'open-rebate-agreement',
            isOpen: (ctx, contract, today) => this.isOpen(ctx, Number(contract.id), today),
            closeExpired: (ctx, today) => this.closeExpired(ctx, today),
        });
    }

    // Settlement runs for ended agreements too; the accrual tail is booked first because ended ones are not accrued.
    async closeExpired(ctx: RequestContext, today: string): Promise<number> {
        await recordContractEnds(this.connection, ctx, today);
        let closed = 0;
        let after = 0;
        for (;;) {
            const rows = await ctxQuery<Array<{ id: number; uuid: string; periodTo: string }>>(
                this.connection,
                ctx,
                `SELECT id, uuid, "periodTo"::text FROM rebate_agreement
                  WHERE id > $1 AND ${EXPIRED} ORDER BY id LIMIT ${BATCH}`,
                [after, today],
            );
            for (const row of rows) {
                after = row.id;
                await this.accrueTail(ctx, row.uuid, row.periodTo);
                closed += await this.end(ctx, row.uuid, today);
            }
            if (rows.length < BATCH) break;
        }
        return closed + (await this.closeUncovered(ctx, today));
    }

    // The elapsed period is cut at the last contract end, so the settlement run sees it as closed.
    private async closeUncovered(ctx: RequestContext, today: string): Promise<number> {
        let closed = 0;
        let after = 0;
        for (;;) {
            const rows = await ctxQuery<Array<{ id: number; uuid: string; end: string }>>(
                this.connection,
                ctx,
                `SELECT a.id, a.uuid, GREATEST(a."periodFrom", LEAST(a."periodTo",
                        (SELECT MAX(${contractEndSql('k', 'c', '$2::date')}) FROM rebate_agreement_contract c
                           JOIN contract k ON k.id = c."contractId" WHERE c."agreementUuid" = a.uuid)))::text AS end
                   FROM rebate_agreement a WHERE a.id > $1 AND ${UNCOVERED} ORDER BY a.id LIMIT ${BATCH}`,
                [after, today],
            );
            for (const row of rows) {
                after = row.id;
                await this.accrueTail(ctx, row.uuid, row.end);
                closed += await this.endUncovered(ctx, row.uuid, row.end, today);
            }
            if (rows.length < BATCH) return closed;
        }
    }

    private async accrueTail(ctx: RequestContext, uuid: string, asOf: string): Promise<void> {
        try {
            await this.accrual.accrue(ctx, uuid, asOf);
        } catch (error: unknown) {
            Logger.error(`Tail accrual of agreement ${uuid} failed: ${String(error)}`, 'Rebate');
        }
    }

    private endUncovered(
        ctx: RequestContext,
        uuid: string,
        end: string,
        today: string,
    ): Promise<number> {
        return withAggregateLock(this.connection, ctx, rebateLockKey(uuid), async tx => {
            const [rows] = await ctxQuery<[unknown[], number]>(
                this.connection,
                tx,
                `UPDATE rebate_agreement a SET status = 'ended', "periodTo" = $3, "updatedAt" = now()
                  WHERE a.uuid = $1 AND ${UNCOVERED} RETURNING uuid`,
                [uuid, today, end],
            );
            return rows.length;
        });
    }

    private end(ctx: RequestContext, uuid: string, today: string): Promise<number> {
        return withAggregateLock(this.connection, ctx, rebateLockKey(uuid), async tx => {
            const [rows] = await ctxQuery<[unknown[], number]>(
                this.connection,
                tx,
                `UPDATE rebate_agreement SET status = 'ended', "updatedAt" = now()
                  WHERE uuid = $1 AND ${EXPIRED} RETURNING uuid`,
                [uuid, today],
            );
            return rows.length;
        });
    }

    async isOpen(ctx: RequestContext, contractId: number, today: string): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM rebate_agreement_contract c JOIN rebate_agreement a ON a.uuid = c."agreementUuid"
              WHERE c."contractId" = $1 AND a."periodTo" >= $2
                AND a.status IN ('checking', 'approval')
                AND NOT EXISTS (${OTHER_LIVE}) LIMIT 1`,
            [contractId, today],
        );
        return rows.length > 0;
    }
}
