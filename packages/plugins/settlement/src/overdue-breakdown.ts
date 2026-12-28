import type { SettlementBalanceCard } from './settlement-shop.types';

const DAY_MS = 86_400_000;

export interface OverdueContractLine {
    contractId: string | null;
    contractName: string | null;
    organizationName: string | null;
    currency: string;
    termDays: number | null;
    individualTerm: boolean;
    overdue: number;
    balance: number;
    oldestDueDate: Date | null;
    daysOverdue: number | null;
}

export interface OverpaymentLine {
    currency: string;
    amount: number;
}

export interface OverdueBreakdown {
    contracts: OverdueContractLine[];
    overpaymentOtherContracts: OverpaymentLine[];
}

// Overdue is aged inside each contract; an overpayment on one contract never offsets another, so it is shown beside the lines.
export function buildOverdueBreakdown(
    cards: readonly SettlementBalanceCard[],
    now: Date,
): OverdueBreakdown {
    const contracts = cards
        .filter(c => c.contractId !== null && c.overdue > 0)
        .map(
            (c): OverdueContractLine => ({
                contractId: c.contractId,
                contractName: c.contractName,
                organizationName: c.organizationName,
                currency: c.currency,
                termDays: c.termDays ?? null,
                individualTerm: c.individualTerm === true,
                overdue: c.overdue,
                balance: c.currentBalance,
                oldestDueDate: c.oldestOverdueDue,
                daysOverdue: c.oldestOverdueDue
                    ? Math.max(
                          0,
                          Math.floor((now.getTime() - c.oldestOverdueDue.getTime()) / DAY_MS),
                      )
                    : null,
            }),
        )
        .sort(
            (a, b) =>
                (a.oldestDueDate?.getTime() ?? Infinity) - (b.oldestDueDate?.getTime() ?? Infinity),
        );
    const over = new Map<string, number>();
    const listed = new Set(contracts.map(c => c.contractId));
    for (const c of cards)
        if (c.contractId !== null && c.currentBalance < 0 && !listed.has(c.contractId))
            over.set(c.currency, (over.get(c.currency) ?? 0) - c.currentBalance);
    return {
        contracts,
        overpaymentOtherContracts: [...over].map(([currency, amount]) => ({ currency, amount })),
    };
}
