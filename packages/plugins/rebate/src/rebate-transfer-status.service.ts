import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { decideTransfer, type TransferFact, type TransferStatus } from './rebate-transfer-fact';

export type TransferOutcome = 'applied' | 'ignored' | 'unknown-settlement';

// Stores what the ERP side reported about a settlement; the settlement itself is never edited. Safe for redelivery and any order of facts.
@Injectable()
export class RebateTransferStatusService {
    constructor(private readonly connection: TransactionalConnection) {}

    async apply(
        ctx: RequestContext,
        settlementUuid: string,
        fact: TransferFact,
    ): Promise<TransferOutcome> {
        return withAggregateLock(
            this.connection,
            ctx,
            `rebate-settlement:${settlementUuid}`,
            async txCtx => {
                const [row] = await ctxQuery<Array<{ version: number; status: TransferStatus }>>(
                    this.connection,
                    txCtx,
                    `SELECT 1 AS version, "erpTransferStatus" AS status FROM rebate_settlement WHERE uuid = $1 LIMIT 1`,
                    [settlementUuid],
                );
                if (!row) return 'unknown-settlement';
                const decision = decideTransfer(row, fact);
                if (!decision.apply) return 'ignored';
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE rebate_settlement SET "erpTransferStatus" = $2, "erpId" = $3, "erpTransferNote" = $4, "updatedAt" = now() WHERE uuid = $1`,
                    [settlementUuid, decision.status, decision.erpId, decision.note],
                );
                return 'applied';
            },
        );
    }
}
