import { Injectable, OnModuleInit } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractDependentRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateAccrualService } from '../rebate-accrual.service';
import { rebateLockKey } from '../rebate-basis';

const BATCH = 200;

const EXPIRED = `status IN ('active', 'suspended') AND "periodTo" < $2`;

// Another covered contract that is not terminated, finished or past its own term.
const OTHER_LIVE = `SELECT 1 FROM rebate_agreement_contract o JOIN contract k ON k.id = o."contractId"
    WHERE o."agreementUuid" = a.uuid AND o."contractId" <> $1 AND k."isActive" AND k."finishedOn" IS NULL
      AND (k."autoRenewal" OR k."validTo" IS NULL OR k."validTo" >= $2)`;

// An agreement past its period is ended here; a running one holds only its last live contract (interim until #484).
@Injectable()
export class RebateContractDependent implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: ContractDependentRegistry,
        private readonly accrual: RebateAccrualService,
    ) {}

    onModuleInit(): void {
        this.registry.register({
            reason: 'open-rebate-agreement',
            isOpen: (ctx, contract, today) => this.isOpen(ctx, Number(contract.id), today),
            closeExpired: (ctx, today) => this.closeExpired(ctx, today),
        });
    }

    // Settlement runs for ended agreements too; the accrual tail is booked first because ended ones are not accrued.
    async closeExpired(ctx: RequestContext, today: string): Promise<number> {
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
                try {
                    await this.accrual.accrue(ctx, row.uuid, row.periodTo);
                } catch (error: unknown) {
                    Logger.error(
                        `Tail accrual of agreement ${row.uuid} failed: ${String(error)}`,
                        'Rebate',
                    );
                }
                closed += await this.end(ctx, row.uuid, today);
            }
            if (rows.length < BATCH) return closed;
        }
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
                AND a.status IN ('checking', 'approval', 'active', 'suspended')
                AND NOT EXISTS (${OTHER_LIVE}) LIMIT 1`,
            [contractId, today],
        );
        return rows.length > 0;
    }
}
