import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'crypto';
import { RebateSettlementOutboundService } from '@mivend/plugin-rebate';

import { ctxQuery } from 'shared';

import { outboundNoop, outboundSend, outboundSkip } from './outbound-gateway';
import type { OutboundBuildResult } from './outbound-gateway';

// One `ready` event per settlement; anything the ERP cannot take unambiguously is a recorded skip, rebuilt after the cause is fixed.
@Injectable()
export class RebateSettlementReadyBuilder {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settlements: RebateSettlementOutboundService,
    ) {}

    async build(ctx: RequestContext, settlementUuid: string): Promise<OutboundBuildResult> {
        const [queued] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM integration_outbox WHERE event_type = 'rebate-settlement.ready'
               AND payload ->> 'settlementUuid' = $1 AND status IN ('pending', 'published', 'failed') LIMIT 1`,
            [settlementUuid],
        );
        if (queued) return outboundNoop('the settlement is already queued or sent');
        const s = await this.settlements.load(ctx, settlementUuid);
        if (!s) return outboundSkip(`no rebate settlement ${settlementUuid}`);
        if (s.counterpartyErpIds.length === 0)
            return outboundSkip('the partner had no counterparty in the period');
        if (!s.recipientErpId)
            return outboundSkip('no unambiguous recipient counterparty of the bonus');
        if (s.organizationIds.length !== 1) {
            return outboundSkip(
                `${s.organizationIds.length} organizations in the contracts of the partner, one expected`,
            );
        }
        if (!s.recipientHasContract) {
            return outboundSkip(
                'the recipient counterparty of the bonus has no contract with the organization of the settlement',
            );
        }
        return outboundSend([
            {
                payload: {
                    type: 'ready',
                    eventId: randomUUID(),
                    settlementUuid: s.settlementUuid,
                    settlementNumber: s.settlementNumber,
                    version: s.version,
                    agreementUuid: s.agreementUuid,
                    agreementNumber: s.agreementNumber,
                    partnerUuid: s.partnerUuid,
                    counterpartyIds: s.counterpartyErpIds,
                    recipientCounterpartyId: s.recipientErpId,
                    organizationId: s.organizationIds[0],
                    periodFrom: s.periodFrom,
                    periodTo: s.periodTo,
                    currencyCode: s.currencyCode,
                    factBase: s.factBase,
                    ratePercent: s.ratePercent,
                    settledBefore: s.settledBefore,
                    amount: s.amount,
                    createdAt: s.createdAt.toISOString(),
                },
            },
        ]);
    }
}
