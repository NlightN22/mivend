import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'crypto';
import {
    RebateSettlementOutboundService,
    RebateSettlementPartsService,
} from '@mivend/plugin-rebate';

import { ctxQuery } from 'shared';

import { outboundNoop, outboundSend, outboundSkip } from './outbound-gateway';
import type { OutboundLine, RebateSettlementOutbound } from '@mivend/plugin-rebate';
import type { OutboundBuildResult, OutboundEventDraft } from './outbound-gateway';

const LINES_PER_CHUNK = 2000;

// One lines set and one header (`ready` or `recovery`) per settlement; anything the ERP cannot take unambiguously is a recorded skip, rebuilt after the cause is fixed.
@Injectable()
export class RebateSettlementReadyBuilder {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly settlements: RebateSettlementOutboundService,
        private readonly parts: RebateSettlementPartsService,
    ) {}

    async build(ctx: RequestContext, settlementUuid: string): Promise<OutboundBuildResult> {
        const [queued] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM integration_outbox WHERE event_type = 'rebate-settlement.ready'
               AND (payload ->> 'settlementUuid' = $1 OR payload ->> 'parentSettlementUuid' = $1) AND status IN ('pending', 'published', 'failed') LIMIT 1`,
            [settlementUuid],
        );
        if (queued) return outboundNoop('the settlement is already queued or sent');
        const s = await this.settlements.load(ctx, settlementUuid);
        if (!s) return outboundSkip(`no rebate settlement ${settlementUuid}`);
        if (s.counterpartyErpIds.length === 0)
            return outboundSkip('the partner had no counterparty in the period');
        if (!s.recipientErpId)
            return outboundSkip('no unambiguous recipient counterparty of the bonus');
        if (s.organizationIds.length === 0)
            return outboundSkip('no organization in the contracts of the partner');
        const lines = await this.settlements.loadLines(ctx, settlementUuid);
        if (lines.length === 0) return outboundSkip('the settlement has no lines');
        const single = s.organizationIds.length === 1;
        const documents = single
            ? [
                  {
                      uuid: s.settlementUuid,
                      number: s.settlementNumber,
                      organizationId: s.organizationIds[0],
                      amount: s.amount,
                      lines,
                  },
              ]
            : await this.parts.partsOf(
                  ctx,
                  { uuid: s.settlementUuid, number: s.settlementNumber },
                  s.organizationIds,
                  lines,
              );
        if (!documents) {
            return outboundSkip(
                'a line of the settlement cannot be assigned to one organization of its contracts',
            );
        }
        if (documents.length === 0) return outboundSkip('no organization has an amount to pay');
        const events: OutboundEventDraft[] = [];
        for (const doc of documents) {
            const picked = single
                ? {
                      erpId: s.recipientContractErpId,
                      currencyMismatch: s.recipientContractCurrencyMismatch,
                  }
                : await this.parts.recipientContract(
                      ctx,
                      s.recipientErpId,
                      doc.organizationId,
                      s.currencyCode,
                  );
            if (picked.currencyMismatch) {
                return outboundSkip(
                    'the recipient counterparty has no contract in the currency of the settlement',
                );
            }
            const contract = picked.erpId;
            if (!contract) {
                return outboundSkip(
                    'the recipient counterparty of the bonus has no contract with the organization of the settlement',
                );
            }
            const linked = s.linkedSettlementUuid
                ? await this.parts.linkedDocumentUuid(
                      ctx,
                      s.linkedSettlementUuid,
                      doc.organizationId,
                  )
                : null;
            events.push(...this.documentEvents(s, doc, contract, single, linked));
        }
        return outboundSend(events);
    }

    private documentEvents(
        s: RebateSettlementOutbound,
        doc: {
            uuid: string;
            number: string;
            organizationId: string;
            amount: number;
            lines: OutboundLine[];
        },
        recipientContractId: string,
        single: boolean,
        linkedUuid: string | null,
    ): OutboundEventDraft[] {
        const lines = doc.lines;
        const events: OutboundEventDraft[] = [];
        const chunkCount = Math.ceil(lines.length / LINES_PER_CHUNK);
        for (let i = 0; i < chunkCount; i++) {
            events.push({
                payload: {
                    type: 'lines',
                    eventId: randomUUID(),
                    settlementUuid: doc.uuid,
                    ...(single ? {} : { parentSettlementUuid: s.settlementUuid }),
                    version: s.version,
                    chunkIndex: i,
                    chunkCount,
                    lines: lines.slice(i * LINES_PER_CHUNK, (i + 1) * LINES_PER_CHUNK),
                },
            });
        }
        const common = {
            eventId: randomUUID(),
            settlementUuid: doc.uuid,
            settlementNumber: doc.number,
            ...(single
                ? {}
                : {
                      parentSettlementUuid: s.settlementUuid,
                      parentSettlementNumber: s.settlementNumber,
                  }),
            version: s.version,
            agreementUuid: s.agreementUuid,
            agreementNumber: s.agreementNumber,
            partnerUuid: s.partnerUuid,
            counterpartyIds: s.counterpartyErpIds,
            recipientCounterpartyId: s.recipientErpId,
            recipientContractId,
            organizationId: doc.organizationId,
            periodFrom: s.periodFrom,
            periodTo: s.periodTo,
            currencyCode: s.currencyCode,
            amount: doc.amount,
            lineCount: lines.length,
            createdAt: s.createdAt.toISOString(),
        };
        // The lines go first: the consumer assembles the set when the header arrives.
        events.push({
            payload:
                s.kind === 'recovery'
                    ? {
                          type: 'recovery',
                          ...common,
                          linkedSettlementUuid: linkedUuid,
                          linkedSettlementNumber: s.linkedSettlementNumber,
                          reason: `Returns after the payout of settlement ${s.linkedSettlementNumber}`,
                      }
                    : {
                          type: 'ready',
                          ...common,
                          factBase: s.factBase,
                          ratePercent: s.ratePercent,
                          settledBefore: s.settledBefore,
                      },
        });
        return events;
    }
}
