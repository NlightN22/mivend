import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { pickContract } from './rebate-settlement-parts';
import { MAX_SETTLEMENT_LINES } from './rebate-settlement-lines.service';

const MAX_COUNTERPARTIES = 1000;

export interface RebateSettlementOutbound {
    settlementUuid: string;
    settlementNumber: string;
    version: number;
    agreementUuid: string;
    agreementNumber: string;
    partnerUuid: string;
    counterpartyErpIds: string[];
    // Null when the document names no counterparty that is still the partner's.
    recipientErpId: string | null;
    organizationIds: string[];
    // The recipient's contract with the organization (the main one first); the ERP rejects a recipient without one.
    recipientContractErpId: string | null;
    // The recipient has contracts with the organization, none in the currency of the settlement.
    recipientContractCurrencyMismatch: boolean;
    kind: 'regular' | 'recovery';
    // The settlement a recovery withholds from.
    linkedSettlementUuid: string | null;
    linkedSettlementNumber: string | null;
    periodFrom: string;
    periodTo: string;
    currencyCode: string;
    factBase: number;
    ratePercent: string;
    settledBefore: number;
    amount: number;
    createdAt: Date;
}

export interface OutboundLine {
    documentId: string;
    documentType: 'sale' | 'return';
    baseDocumentId?: string;
    productErpId: string;
    quantity: string | null;
    baseAmount: number;
    rebateAmount: number;
}

interface Head {
    kind: 'regular' | 'recovery';
    recalculationVersion: number;
    linkedSettlementUuid: string | null;
    linkedSettlementNumber: string | null;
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
            // For a program the ERP gets the participation as the agreement uuid (unique per participant) and the program number.
            `SELECT s.kind, s."recalculationVersion", s."correctsSettlementUuid" AS "linkedSettlementUuid", o.number AS "linkedSettlementNumber",
                    s.uuid AS "settlementUuid", s.number AS "settlementNumber", COALESCE(a.uuid, x.uuid) AS "agreementUuid",
                    COALESCE(a.number, p.number) AS "agreementNumber", COALESCE(a."partnerUuid", x."partnerUuid") AS "partnerUuid",
                    COALESCE(a.currency, p.currency) AS "currencyCode", s."periodFrom"::text, s."periodTo"::text, s."factBase"::text,
                    s."ratePercent"::text, s."settledBefore"::text, (s.amount + s."adjustmentAmount")::text AS amount, s."createdAt"
               FROM rebate_settlement s
               LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
               LEFT JOIN rebate_program_participation x ON s."programUuid" IS NOT NULL AND x.uuid = s."agreementUuid"
               LEFT JOIN rebate_program p ON p.uuid = s."programUuid"
               LEFT JOIN rebate_settlement o ON o.uuid = s."correctsSettlementUuid"
              WHERE s.uuid = $1 AND s.status = 'confirmed'
                AND (CASE WHEN s.kind = 'recovery' THEN s.amount + s."adjustmentAmount" < 0 ELSE s.amount + s."adjustmentAmount" > 0 END)
                AND COALESCE(a.uuid, x.uuid) IS NOT NULL LIMIT 1`,
            [settlementUuid],
        );
        if (!head) return null;
        const [recipient] = await ctxQuery<Array<{ erpId: string }>>(
            this.connection,
            ctx,
            `SELECT c."erpId" FROM rebate_settlement s
               LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
               LEFT JOIN rebate_program_participation x ON s."programUuid" IS NOT NULL AND x.uuid = s."agreementUuid"
               JOIN counterparty c ON c.id = COALESCE(a."recipientCounterpartyId", x."recipientCounterpartyId")
               JOIN partner_counterparty pc ON pc."counterpartyId" = c.id AND pc."validFrom" <= current_date
                AND (pc."validTo" IS NULL OR pc."validTo" > current_date)
               JOIN partner p ON p.id = pc."partnerId" AND p.uuid = COALESCE(a."partnerUuid", x."partnerUuid")
              WHERE s.uuid = $1 LIMIT 1`,
            [settlementUuid],
        );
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
        // An agreement names its contracts; a program has none, so all contracts of the counterparties decide.
        const organizations =
            counterparties.length === 0
                ? []
                : await ctxQuery<Array<{ organizationId: string }>>(
                      this.connection,
                      ctx,
                      `WITH covered AS (
                           SELECT ac."contractId" FROM rebate_settlement s
                             JOIN rebate_agreement_contract ac ON ac."agreementUuid" = s."agreementUuid"
                            WHERE s.uuid = $2 AND s."programUuid" IS NULL)
                       SELECT DISTINCT "organizationId" FROM contract
                        WHERE CASE WHEN EXISTS (SELECT 1 FROM covered) THEN id IN (SELECT "contractId" FROM covered)
                                   ELSE "counterpartyId" = ANY($1::text[]) END
                        LIMIT 100`,
                      [counterparties.map(c => String(c.id)), settlementUuid],
                  );
        const recipientContracts =
            !recipient || organizations.length !== 1
                ? []
                : await ctxQuery<Array<{ erpId: string; currency: string | null }>>(
                      this.connection,
                      ctx,
                      `SELECT k."erpId", k.currency FROM counterparty c JOIN contract k
                          ON (k."counterpartyId" = c.id::text OR k."erpId" = c."mainContractId")
                        WHERE c."erpId" = $1 AND k."organizationId" = $2
                        ORDER BY (k."erpId" = c."mainContractId") DESC, k."erpId" LIMIT 100`,
                      [recipient.erpId, organizations[0].organizationId],
                  );
        const contract = pickContract(recipientContracts, head.currencyCode);
        return {
            settlementUuid: head.settlementUuid,
            settlementNumber: head.settlementNumber,
            version: head.kind === 'recovery' ? head.recalculationVersion : 1,
            kind: head.kind,
            linkedSettlementUuid: head.linkedSettlementUuid,
            linkedSettlementNumber: head.linkedSettlementNumber,
            agreementUuid: head.agreementUuid,
            agreementNumber: head.agreementNumber,
            partnerUuid: head.partnerUuid,
            counterpartyErpIds: counterparties.map(c => c.erpId),
            recipientErpId: recipient?.erpId ?? null,
            organizationIds: organizations.map(o => o.organizationId),
            recipientContractErpId: contract.erpId,
            recipientContractCurrencyMismatch: contract.currencyMismatch,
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

    // Every line of the settlement in the order they were stored (document, then product).
    async loadLines(ctx: RequestContext, settlementUuid: string): Promise<OutboundLine[]> {
        const rows = await ctxQuery<
            Array<
                Omit<OutboundLine, 'baseAmount' | 'rebateAmount' | 'baseDocumentId'> & {
                    baseDocumentId: string | null;
                    baseAmount: string;
                    rebateAmount: string;
                }
            >
        >(
            this.connection,
            ctx,
            `SELECT "documentId", "documentType", "baseDocumentId", "productErpId", quantity::text AS quantity,
                    "baseAmount"::text AS "baseAmount", "rebateAmount"::text AS "rebateAmount"
               FROM rebate_settlement_line WHERE "settlementUuid" = $1 ORDER BY id LIMIT ${MAX_SETTLEMENT_LINES + 1}`,
            [settlementUuid],
        );
        if (rows.length > MAX_SETTLEMENT_LINES)
            throw new Error('Too many lines for one settlement');
        return rows.map(r => ({
            documentId: r.documentId,
            documentType: r.documentType,
            ...(r.baseDocumentId ? { baseDocumentId: r.baseDocumentId } : {}),
            productErpId: r.productErpId,
            quantity: r.quantity,
            baseAmount: Number(r.baseAmount),
            rebateAmount: Number(r.rebateAmount),
        }));
    }
}
