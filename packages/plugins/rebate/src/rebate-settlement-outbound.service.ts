import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

const MAX_COUNTERPARTIES = 1000;

export interface RebateSettlementOutbound {
    settlementUuid: string;
    settlementNumber: string;
    version: number;
    agreementUuid: string;
    agreementNumber: string;
    partnerUuid: string;
    counterpartyErpIds: string[];
    organizationIds: string[];
    periodFrom: string;
    periodTo: string;
    currencyCode: string;
    factBase: number;
    ratePercent: string;
    settledBefore: number;
    amount: number;
    createdAt: Date;
}

interface Head {
    settlementUuid: string;
    settlementNumber: string;
    agreementUuid: string;
    agreementNumber: string;
    partnerUuid: string;
    currencyCode: string;
    periodFrom: string;
    periodTo: string;
    factBase: string;
    ratePercent: string;
    settledBefore: string;
    amount: string;
    createdAt: Date;
}

// What the exchange needs to send one settlement: the counterparties that belonged to the partner in the period and their organizations.
@Injectable()
export class RebateSettlementOutboundService {
    constructor(private readonly connection: TransactionalConnection) {}

    async load(
        ctx: RequestContext,
        settlementUuid: string,
    ): Promise<RebateSettlementOutbound | null> {
        const [head] = await ctxQuery<Head[]>(
            this.connection,
            ctx,
            `SELECT s.uuid AS "settlementUuid", s.number AS "settlementNumber", a.uuid AS "agreementUuid", a.number AS "agreementNumber",
                    a."partnerUuid", a.currency AS "currencyCode", s."periodFrom"::text, s."periodTo"::text, s."factBase"::text,
                    s."ratePercent"::text, s."settledBefore"::text, s.amount::text, s."createdAt"
               FROM rebate_settlement s JOIN rebate_agreement a ON a.uuid = s."agreementUuid" WHERE s.uuid = $1 LIMIT 1`,
            [settlementUuid],
        );
        if (!head) return null;
        const counterparties = await ctxQuery<Array<{ id: number; erpId: string }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT c.id, c."erpId" FROM partner_counterparty pc
               JOIN partner p ON p.id = pc."partnerId" JOIN counterparty c ON c.id = pc."counterpartyId"
              WHERE p.uuid = $1 AND pc."validFrom" <= $3::date AND (pc."validTo" IS NULL OR pc."validTo" >= $2::date)
              LIMIT ${MAX_COUNTERPARTIES + 1}`,
            [head.partnerUuid, head.periodFrom, head.periodTo],
        );
        if (counterparties.length > MAX_COUNTERPARTIES)
            throw new Error('Too many counterparties for one settlement');
        const organizations =
            counterparties.length === 0
                ? []
                : await ctxQuery<Array<{ organizationId: string }>>(
                      this.connection,
                      ctx,
                      `SELECT DISTINCT "organizationId" FROM contract WHERE "counterpartyId" = ANY($1::text[]) LIMIT 100`,
                      [counterparties.map(c => String(c.id))],
                  );
        return {
            settlementUuid: head.settlementUuid,
            settlementNumber: head.settlementNumber,
            version: 1,
            agreementUuid: head.agreementUuid,
            agreementNumber: head.agreementNumber,
            partnerUuid: head.partnerUuid,
            counterpartyErpIds: counterparties.map(c => c.erpId),
            organizationIds: organizations.map(o => o.organizationId),
            periodFrom: head.periodFrom,
            periodTo: head.periodTo,
            currencyCode: head.currencyCode,
            factBase: Number(head.factBase),
            ratePercent: Number(head.ratePercent).toFixed(4),
            settledBefore: Number(head.settledBefore),
            amount: Number(head.amount),
            createdAt: head.createdAt,
        };
    }
}
