import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { PlannedPartner } from './initial-limits-plan.service';

export const REPORT_COLUMNS = [
    'partnerNumber',
    'partnerName',
    'counterpartyId',
    'counterpartyErpId',
    'counterpartyName',
    'contractId',
    'apply',
    'limit',
    'termDays',
    'partnerLimit',
    'partnerTermDays',
    'proposedLimitRub',
    'proposedTermDays',
    'monthlyTurnoverRub',
] as const;

interface ContractFigures {
    id: number;
    creditLimit: string | null;
    debtDaysLimit: number | null;
}
interface PartnerFigures {
    id: number;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
}

const cell = (value: unknown): string =>
    value === null || value === undefined ? '' : String(value).replace(/[\t\r\n]+/g, ' ');
const rub = (minor: bigint): string => (Number(minor) / 100).toFixed(2);

// The stored figures are read at call time, so the report before a run and the one after it have the same columns and can be diffed.
@Injectable()
export class InitialLimitsReportService {
    constructor(private readonly connection: TransactionalConnection) {}

    // One row per counterparty with the figures before the run (from the plan) and the stored ones now.
    async resultTsv(ctx: RequestContext, plan: PlannedPartner[]): Promise<string> {
        const { contracts } = await this.figures(ctx, plan);
        const head = [
            'partnerNumber',
            'counterpartyErpId',
            'counterpartyName',
            'contractId',
            'limitBefore',
            'limitAfter',
            'daysBefore',
            'daysAfter',
            'monthlyTurnoverRub',
            'rule',
        ];
        const lines = plan.flatMap(p =>
            p.counterparties.map(c => {
                const now = c.contractId === null ? undefined : contracts.get(c.contractId);
                const rule =
                    c.apply === 'auto'
                        ? `auto, term from ${c.proposal.termSource}`
                        : c.apply === 'manual'
                          ? 'manual review: monthly turnover at or above the auto line'
                          : c.apply === 'no-history'
                            ? 'skipped: no sales in the window'
                            : 'skipped: no open credit contract';
                return [
                    p.number,
                    c.counterpartyErpId,
                    c.name,
                    c.contractId,
                    c.currentLimit,
                    now?.creditLimit,
                    c.currentDebtDays,
                    now?.debtDaysLimit,
                    rub(c.proposal.monthlyTurnoverMinor),
                    rule,
                ]
                    .map(cell)
                    .join('\t');
            }),
        );
        return `${[head.join('\t'), ...lines].join('\n')}\n`;
    }

    private async figures(
        ctx: RequestContext,
        plan: PlannedPartner[],
    ): Promise<{ contracts: Map<number, ContractFigures>; partners: Map<number, PartnerFigures> }> {
        const contractIds = plan.flatMap(p => p.counterparties.flatMap(c => c.contractId ?? []));
        const contracts = new Map(
            (
                await ctxQuery<ContractFigures[]>(
                    this.connection,
                    ctx,
                    `SELECT id, "creditLimit", "debtDaysLimit" FROM contract WHERE id = ANY($1::int[])`,
                    [contractIds],
                )
            ).map(r => [r.id, r]),
        );
        const partners = new Map(
            (
                await ctxQuery<PartnerFigures[]>(
                    this.connection,
                    ctx,
                    `SELECT id, "creditLimitAmount", "creditTermDays" FROM partner WHERE id = ANY($1::int[])`,
                    [plan.map(p => p.partnerId)],
                )
            ).map(r => [r.id, r]),
        );
        return { contracts, partners };
    }

    async tsv(ctx: RequestContext, plan: PlannedPartner[]): Promise<string> {
        const { contracts, partners } = await this.figures(ctx, plan);
        const lines = plan.flatMap(p =>
            p.counterparties.map(c => {
                const contract = c.contractId === null ? undefined : contracts.get(c.contractId);
                const partner = partners.get(p.partnerId);
                return [
                    p.number,
                    p.name,
                    c.counterpartyId,
                    c.counterpartyErpId,
                    c.name,
                    c.contractId,
                    c.apply,
                    contract?.creditLimit,
                    contract?.debtDaysLimit,
                    partner?.creditLimitAmount,
                    partner?.creditTermDays,
                    c.apply === 'auto' ? rub(c.proposal.amountMinor) : '',
                    c.apply === 'auto' ? c.proposal.termDays : '',
                    rub(c.proposal.monthlyTurnoverMinor),
                ]
                    .map(cell)
                    .join('\t');
            }),
        );
        return `${[REPORT_COLUMNS.join('\t'), ...lines].join('\n')}\n`;
    }
}
