import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, currencyCodesOf } from 'shared';

import {
    proposeInitialLimit,
    rollUpPartner,
    type InitialProposal,
    type PartnerRollup,
} from './initial-limits-calc';
import { CANDIDATES_SQL } from './initial-limits-plan.sql';

export const MAX_PLAN_ROWS = 20_000;

export interface PlannedCounterparty {
    counterpartyId: number;
    counterpartyErpId: string | null;
    name: string;
    contractId: number | null;
    currentLimit: string | null;
    currentDebtDays: number | null;
    proposal: InitialProposal;
    // 'no-contract': the counterparty has no active credit contract to carry the figures.
    apply: 'auto' | 'manual' | 'no-history' | 'no-contract';
}

export interface PlannedPartner {
    partnerId: number;
    number: string;
    name: string;
    counterparties: PlannedCounterparty[];
    // Of the counterparties that would be applied (auto with a contract).
    rollup: PartnerRollup;
}

interface Row {
    partnerId: number;
    partnerNumber: string;
    partnerName: string;
    counterpartyId: number;
    counterpartyErpId: string | null;
    counterpartyName: string;
    contractId: number | null;
    currentLimit: string | null;
    currentDebtDays: number | null;
    turnover6mMinor: string;
    saleDocuments6m: string | number;
}

export type PaymentCycleLookup = (counterpartyErpIds: string[]) => Promise<Map<string, number>>;

// Read-only: what the initial limits would be, per partner; nothing is written.
@Injectable()
export class InitialLimitsPlanService {
    constructor(private readonly connection: TransactionalConnection) {}

    async plan(
        ctx: RequestContext,
        options: {
            partnerIds?: number[];
            groupErpIds?: string[];
            paymentCycles?: PaymentCycleLookup;
            maxRows?: number;
        } = {},
    ): Promise<PlannedPartner[]> {
        const rows = await ctxQueryBounded<Row>(
            this.connection,
            ctx,
            CANDIDATES_SQL,
            [
                currencyCodesOf(ctx.channel.defaultCurrencyCode),
                options.partnerIds ?? null,
                options.groupErpIds ?? null,
            ],
            options.maxRows ?? MAX_PLAN_ROWS,
        );
        const erpIds = rows.flatMap(r => (r.counterpartyErpId ? [r.counterpartyErpId] : []));
        const cycles = options.paymentCycles ? await options.paymentCycles(erpIds) : new Map();
        const byPartner = new Map<number, PlannedPartner>();
        for (const row of rows) {
            const proposal = proposeInitialLimit({
                turnover6mMinor: BigInt(row.turnover6mMinor),
                saleDocuments6m: Number(row.saleDocuments6m),
                paymentCycleDays: row.counterpartyErpId
                    ? (cycles.get(row.counterpartyErpId) ?? null)
                    : null,
            });
            const entry = byPartner.get(row.partnerId) ?? {
                partnerId: row.partnerId,
                number: row.partnerNumber,
                name: row.partnerName,
                counterparties: [],
                rollup: { amountMinor: 0n, termDays: null },
            };
            entry.counterparties.push({
                counterpartyId: row.counterpartyId,
                counterpartyErpId: row.counterpartyErpId,
                name: row.counterpartyName,
                contractId: row.contractId,
                currentLimit: row.currentLimit,
                currentDebtDays: row.currentDebtDays,
                proposal,
                apply: row.contractId === null ? 'no-contract' : proposal.mode,
            });
            byPartner.set(row.partnerId, entry);
        }
        for (const partner of byPartner.values()) {
            partner.rollup = rollUpPartner(
                partner.counterparties.filter(c => c.apply === 'auto').map(c => c.proposal),
            );
        }
        return [...byPartner.values()];
    }
}
