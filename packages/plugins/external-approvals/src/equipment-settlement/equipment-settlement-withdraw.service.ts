import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ContractFormError, EquipmentSettlementApplyService } from '@mivend/plugin-documents';
import { ctxQuery, withAggregateLock } from 'shared';

import { nonFulfilmentLockKey } from '../commitment-non-fulfilment/non-fulfilment-body';

// A request not yet claimed by the sender ends locally; a sent one cannot be cancelled here (no cancel path for this table).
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
                const [row] = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    tx,
                    `SELECT id FROM external_commitment_non_fulfilment_request WHERE "documentUuid" = $1 LIMIT 1`,
                    [uuid],
                );
                if (row) throw new ContractFormError('actAlreadySent');
            }
            const applied = await this.settlement.applyResult(tx, uuid, 'cancelled');
            if (applied.kind !== 'cancelled') throw new ContractFormError('actNotPending');
            return true;
        });
    }
}
