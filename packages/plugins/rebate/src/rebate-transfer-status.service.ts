import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { decideTransfer, type TransferFact, type TransferStatus } from './rebate-transfer-fact';
import { rollUpStatus } from './rebate-settlement-parts';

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
        const [part] = await ctxQuery<Array<{ settlementUuid: string }>>(
            this.connection,
            ctx,
            `SELECT "settlementUuid" FROM rebate_settlement_part WHERE uuid = $1 LIMIT 1`,
            [settlementUuid],
        );
        return withAggregateLock(
            this.connection,
            ctx,
            `rebate-settlement:${part?.settlementUuid ?? settlementUuid}`,
            async txCtx => {
                if (part) return this.applyToPart(txCtx, settlementUuid, part.settlementUuid, fact);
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

    // A fact about one organization's document: stored on the part, then the settlement takes the roll-up of its parts.
    private async applyToPart(
        ctx: RequestContext,
        partUuid: string,
        settlementUuid: string,
        fact: TransferFact,
    ): Promise<TransferOutcome> {
        const [row] = await ctxQuery<Array<{ status: TransferStatus }>>(
            this.connection,
            ctx,
            `SELECT "erpTransferStatus" AS status FROM rebate_settlement_part WHERE uuid = $1`,
            [partUuid],
        );
        const decision = decideTransfer({ status: row.status, version: 1 }, fact);
        if (!decision.apply) return 'ignored';
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_settlement_part SET "erpTransferStatus" = $2, "erpId" = $3, "erpTransferNote" = $4, "updatedAt" = now() WHERE uuid = $1`,
            [partUuid, decision.status, decision.erpId, decision.note],
        );
        const parts = await ctxQuery<
            Array<{ status: TransferStatus; erpId: string | null; note: string | null }>
        >(
            this.connection,
            ctx,
            `SELECT "erpTransferStatus" AS status, "erpId", "erpTransferNote" AS note FROM rebate_settlement_part WHERE "settlementUuid" = $1 ORDER BY number LIMIT 1000`,
            [settlementUuid],
        );
        const status = rollUpStatus(parts.map(p => p.status));
        const refused = parts.find(p => p.status === 'rejected');
        const note =
            status === 'rejected'
                ? (refused?.note ?? null)
                : status === 'posted'
                  ? parts.map(p => p.note).join(', ')
                  : null;
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE rebate_settlement SET "erpTransferStatus" = $2, "erpId" = $3, "erpTransferNote" = $4, "updatedAt" = now() WHERE uuid = $1`,
            [settlementUuid, status, status === 'posted' ? parts[0].erpId : null, note],
        );
        return 'applied';
    }
}
