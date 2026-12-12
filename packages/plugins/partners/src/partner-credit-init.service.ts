import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { initialPartnerCredit, type InitContract, type InitialCredit } from './partner-credit-init';
import { PartnerStructureLogService } from './partner-structure-log.service';

export const CREDIT_INIT_REASON = 'initial credit figures';

export interface PartnerInitialCredit extends InitialCredit {
    partnerId: number;
}

interface ContractRow extends InitContract {
    partnerId: number;
}

const CONTRACTS_PER_PARTNER = 100;

const CONTRACTS_SQL = `SELECT o."partnerId", k."creditLimit", k."debtDaysLimit", k."isActive", k."controlledIndividually",
    (k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId") AS "isMain"
    FROM partner_counterparty o
    JOIN counterparty c ON c.id = o."counterpartyId"
    JOIN contract k ON k."counterpartyId" = o."counterpartyId"::text
    WHERE o."partnerId" = ANY($1::int[]) AND o."validTo" IS NULL AND k."isActive"`;

const WRITE_SQL = `WITH written AS (UPDATE partner p SET "creditLimitAmount" = v.amount, "creditTermDays" = v.term
    FROM unnest($1::int[], $2::numeric[], $3::int[]) AS v(id, amount, term)
    WHERE p.id = v.id AND p."creditLimitAmount" IS NULL AND p."creditTermDays" IS NULL
    RETURNING p.id) SELECT id FROM written`;

// The one system writer of the partner credit figures besides the credit-change approval: it only fills partners that have neither.
@Injectable()
export class PartnerCreditInitService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly log: PartnerStructureLogService,
    ) {}

    async compute(ctx: RequestContext, partnerIds: number[]): Promise<PartnerInitialCredit[]> {
        if (partnerIds.length === 0) return [];
        const rows = await ctxQueryBounded<ContractRow>(
            this.connection,
            ctx,
            CONTRACTS_SQL,
            [partnerIds],
            partnerIds.length * CONTRACTS_PER_PARTNER,
        );
        const byPartner = new Map<number, ContractRow[]>();
        for (const row of rows) {
            const id = Number(row.partnerId);
            byPartner.set(id, [...(byPartner.get(id) ?? []), row]);
        }
        return partnerIds.map(partnerId => ({
            partnerId,
            ...initialPartnerCredit(byPartner.get(partnerId) ?? []),
        }));
    }

    // Caller holds the partner locks; the write and its log row commit with the caller's transaction.
    async write(tx: RequestContext, figures: PartnerInitialCredit[]): Promise<number[]> {
        const setable = figures.filter(f => f.amount !== null || f.termDays !== null);
        if (setable.length === 0) return [];
        const written = await ctxQuery<Array<{ id: number }>>(this.connection, tx, WRITE_SQL, [
            setable.map(f => f.partnerId),
            setable.map(f => f.amount),
            setable.map(f => f.termDays),
        ]);
        const ids = written.map(row => Number(row.id)).sort((a, b) => a - b);
        if (ids.length)
            await this.log.record(tx, {
                operation: 'credit-init',
                reason: CREDIT_INIT_REASON,
                partnerIds: ids,
                counterpartyIds: [],
            });
        return ids;
    }

    async initNew(tx: RequestContext, partnerId: number): Promise<void> {
        await this.write(tx, await this.compute(tx, [partnerId]));
    }
}
