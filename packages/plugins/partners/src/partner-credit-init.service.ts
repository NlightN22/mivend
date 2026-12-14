import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { creditContractSql } from '@mivend/plugin-counterparty';
import { ctxQuery, ctxQueryBounded, QueryTooLargeError } from 'shared';

import { initialPartnerCredit, type InitContract, type InitialCredit } from './partner-credit-init';
import { PartnerStructureLogService } from './partner-structure-log.service';

export const CREDIT_INIT_REASON = 'initial credit figures';

export interface PartnerInitialCredit extends InitialCredit {
    partnerId: number;
    overflow?: boolean;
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
    WHERE o."partnerId" = ANY($1::int[]) AND o."validTo" IS NULL AND k."isActive" AND ${creditContractSql('k')}`;

export const NOT_INITIALISED_SQL = `NOT EXISTS (SELECT 1 FROM partner_structure_log l
    WHERE l.operation = 'credit-init' AND l."partnerIds" @> ARRAY[p.id])`;

const WRITE_SQL = `WITH written AS (UPDATE partner p SET "creditLimitAmount" = v.amount, "creditTermDays" = v.term
    FROM unnest($1::int[], $2::numeric[], $3::int[]) AS v(id, amount, term)
    WHERE p.id = v.id AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
      AND p."creditLimitAmount" IS NULL AND p."creditTermDays" IS NULL AND ${NOT_INITIALISED_SQL}
    RETURNING p.id) SELECT id FROM written`;

// The one system writer of the partner credit figures besides the credit-change approval: it only fills active partners that have neither and were never initialised.
@Injectable()
export class PartnerCreditInitService {
    private readonly logger = new Logger('PartnerCreditInit');

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly log: PartnerStructureLogService,
    ) {}

    // A partner with more contracts than the ceiling keeps empty figures: creation and the backfill never fail on it.
    async compute(ctx: RequestContext, partnerIds: number[]): Promise<PartnerInitialCredit[]> {
        if (partnerIds.length === 0) return [];
        const { rows, overflow } = await this.readContracts(ctx, partnerIds);
        const byPartner = new Map<number, ContractRow[]>();
        for (const row of rows) {
            const id = Number(row.partnerId);
            byPartner.set(id, [...(byPartner.get(id) ?? []), row]);
        }
        return partnerIds.map(partnerId => {
            const contracts = byPartner.get(partnerId) ?? [];
            if (!overflow.has(partnerId) && contracts.length <= CONTRACTS_PER_PARTNER)
                return { partnerId, ...initialPartnerCredit(contracts) };
            this.logger.warn(
                `Partner ${partnerId}: over ${CONTRACTS_PER_PARTNER} contracts, credit figures left empty`,
            );
            return { partnerId, amount: null, termDays: null, overflow: true };
        });
    }

    private async readContracts(
        ctx: RequestContext,
        partnerIds: number[],
    ): Promise<{ rows: ContractRow[]; overflow: Set<number> }> {
        const overflow = new Set<number>();
        try {
            return { rows: await this.readBounded(ctx, partnerIds), overflow };
        } catch (error) {
            if (!(error instanceof QueryTooLargeError)) throw error;
        }
        const rows: ContractRow[] = [];
        for (const partnerId of partnerIds) {
            try {
                rows.push(...(await this.readBounded(ctx, [partnerId])));
            } catch (error) {
                if (!(error instanceof QueryTooLargeError)) throw error;
                overflow.add(partnerId);
            }
        }
        return { rows, overflow };
    }

    private readBounded(ctx: RequestContext, partnerIds: number[]): Promise<ContractRow[]> {
        return ctxQueryBounded<ContractRow>(
            this.connection,
            ctx,
            CONTRACTS_SQL,
            [partnerIds],
            partnerIds.length * CONTRACTS_PER_PARTNER,
        );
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
