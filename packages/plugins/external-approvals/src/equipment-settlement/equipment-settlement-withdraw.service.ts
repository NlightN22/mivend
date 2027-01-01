import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ContractFormError, EquipmentSettlementApplyService } from '@mivend/plugin-documents';
import { ctxQuery, withAggregateLock } from 'shared';

import { isTerminalFailure } from './equipment-settlement-failure.service';
import { nonFulfilmentLockKey } from '../commitment-non-fulfilment/non-fulfilment-body';

// A queued request ends locally, as does a terminally failed one (Work holds no approval); a sent or retry-exhausted one cannot (no cancel path).
const END_QUEUED = `WITH upd AS (UPDATE external_commitment_non_fulfilment_request
    SET status = 'completed', outcome = 'cancelled', "completedAt" = now(), "updatedAt" = now()
    WHERE "documentUuid" = $1 AND status = 'queued' RETURNING id) SELECT id FROM upd`;

@Injectable()
export class EquipmentSettlementWithdrawService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settlement: EquipmentSettlementApplyService,
    ) {}

    async withdraw(ctx: RequestContext, actUuid: string): Promise<boolean> {
        const uuid = actUuid.toLowerCase();
        await this.settlement.assertWithdrawable(ctx, uuid);
        return withAggregateLock(this.connection, ctx, nonFulfilmentLockKey(uuid), async tx => {
            const ended = await ctxQuery<Array<{ id: number }>>(this.connection, tx, END_QUEUED, [
                uuid,
            ]);
            if (ended.length === 0) {
                const [row] = await ctxQuery<Array<{ status: string; httpStatus: number | null }>>(
                    this.connection,
                    tx,
                    `SELECT status, "httpStatus" FROM external_commitment_non_fulfilment_request WHERE "documentUuid" = $1 LIMIT 1`,
                    [uuid],
                );
                if (row && !isTerminalFailure(row.status, row.httpStatus)) {
                    throw new ContractFormError('actAlreadySent');
                }
            }
            const applied = await this.settlement.applyResult(tx, uuid, 'cancelled');
            if (applied.kind !== 'cancelled') throw new ContractFormError('actNotPending');
            return true;
        });
    }
}
