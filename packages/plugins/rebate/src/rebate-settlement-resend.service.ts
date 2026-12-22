import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { RebateSettlement } from './entities/rebate-settlement.entity';
import { RebateReviewError } from './rebate-review-error';
import { assertRecipientInPartner } from './rebate-settlement-recipient';
import { RebateSettlementResendPort } from './rebate-settlement-resend.port';

// Sends a settlement the ERP refused once more, unchanged. Back to 'not_sent', so the answer about this delivery applies.
@Injectable()
export class RebateSettlementResendService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: RebateSettlementResendPort,
    ) {}

    // The lock of the incoming facts: a double click or a late answer sees the committed status.
    resend(ctx: RequestContext, uuid: string): Promise<void> {
        return withAggregateLock(this.connection, ctx, `rebate-settlement:${uuid}`, async txCtx => {
            const repo = this.connection.getRepository(txCtx, RebateSettlement);
            const settlement = await repo.findOne({ where: { uuid } });
            if (!settlement) throw new RebateReviewError('NOT_FOUND');
            if (settlement.status !== 'confirmed' || settlement.erpTransferStatus !== 'rejected') {
                throw new RebateReviewError('NOT_REJECTED');
            }
            await assertRecipientInPartner(this.connection, txCtx, uuid);
            if (!(await this.port.requeue(txCtx, uuid))) {
                throw new RebateReviewError('NOTHING_SENT');
            }
            settlement.erpTransferStatus = 'not_sent';
            settlement.erpTransferNote = null;
            await repo.save(settlement);
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_settlement_part SET "erpTransferStatus" = 'not_sent', "erpTransferNote" = NULL, "erpId" = NULL WHERE "settlementUuid" = $1 AND "erpTransferStatus" = 'rejected'`,
                [uuid],
            );
        });
    }
}
