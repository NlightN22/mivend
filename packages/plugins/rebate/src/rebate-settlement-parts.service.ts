import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { OutboundLine } from './rebate-settlement-outbound.service';
import type { ContractPick } from './rebate-settlement-parts';
import { partNumber, partUuid, pickContract, splitByOrganization } from './rebate-settlement-parts';

export interface SettlementPartData {
    uuid: string;
    number: string;
    organizationId: string;
    amount: number;
    lines: OutboundLine[];
}

// The ERP documents of a settlement that covers several organizations: the settlement stays one, only its publication is split.
@Injectable()
export class RebateSettlementPartsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when a line cannot be assigned to exactly one organization of the settlement.
    async partsOf(
        ctx: RequestContext,
        settlement: { uuid: string; number: string },
        organizationIds: string[],
        lines: OutboundLine[],
    ): Promise<SettlementPartData[] | null> {
        const documents = [...new Set(lines.map(l => l.baseDocumentId ?? l.documentId))];
        const rows = await ctxQuery<Array<{ erpId: string; orgs: string[] }>>(
            this.connection,
            ctx,
            `SELECT d."erpId", array_agg(DISTINCT e."organizationErpId") AS orgs
               FROM settlement_document d JOIN settlement_document_entry e ON e."documentId" = d.id
              WHERE d."erpId" = ANY($1::text[]) GROUP BY d."erpId"`,
            [documents],
        );
        const orgOf = new Map(rows.map(r => [r.erpId, r.orgs.length === 1 ? r.orgs[0] : null]));
        const owned = lines.map(line => ({
            line,
            organizationId: orgOf.get(line.baseDocumentId ?? line.documentId) ?? null,
        }));
        const ordered = [...organizationIds].sort((a, b) => (a < b ? -1 : 1));
        const amounts = splitByOrganization(
            owned.map(o => ({
                organizationId: o.organizationId,
                rebateAmount: o.line.rebateAmount,
            })),
            ordered,
        );
        if (!amounts) return null;
        const parts: SettlementPartData[] = [];
        // An organization with nothing to pay gets no document (the ERP takes only a non-zero amount); the numbers stay by organization.
        for (const [index, part] of amounts.entries()) {
            if (part.amount === 0) continue;
            const uuid = partUuid(settlement.uuid, part.organizationId);
            const number = partNumber(settlement.number, index);
            await ctxQuery(
                this.connection,
                ctx,
                `INSERT INTO rebate_settlement_part (uuid, "settlementUuid", "organizationId", number, amount)
                 VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("settlementUuid", "organizationId") DO NOTHING`,
                [uuid, settlement.uuid, part.organizationId, number, part.amount],
            );
            parts.push({
                uuid,
                number,
                organizationId: part.organizationId,
                amount: part.amount,
                lines: owned.filter(o => o.organizationId === part.organizationId).map(o => o.line),
            });
        }
        return parts;
    }

    // The recipient's contract with the organization, the main one first; the ERP rejects a recipient without one.
    async recipientContract(
        ctx: RequestContext,
        recipientErpId: string,
        organizationId: string,
        currency: string,
    ): Promise<ContractPick> {
        const rows = await ctxQuery<Array<{ erpId: string; currency: string | null }>>(
            this.connection,
            ctx,
            `SELECT k."erpId", k.currency FROM counterparty c JOIN contract k
                ON (k."counterpartyId" = c.id::text OR k."erpId" = c."mainContractId")
              WHERE c."erpId" = $1 AND k."organizationId" = $2
              ORDER BY (k."erpId" = c."mainContractId") DESC, k."erpId" LIMIT 100`,
            [recipientErpId, organizationId],
        );
        return pickContract(rows, currency);
    }

    // The document of the settlement a recovery withholds from, for the organization of the recovery: its part when that settlement was published in parts, else the settlement itself.
    async linkedDocumentUuid(
        ctx: RequestContext,
        linkedSettlementUuid: string,
        organizationId: string,
    ): Promise<string> {
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `SELECT uuid FROM rebate_settlement_part WHERE "settlementUuid" = $1 AND "organizationId" = $2 LIMIT 1`,
            [linkedSettlementUuid, organizationId],
        );
        return row?.uuid ?? linkedSettlementUuid;
    }
}
