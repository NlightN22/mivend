import type { PartnerCreditContractLineInput } from './generated/graphql';
import { validDays, validLimit } from './contractLimitRules';

export interface ContractLineDraft {
    contractId: string;
    number: string;
    name: string;
    counterpartyName: string;
    currentLimit: string | null;
    currentDays: number | null;
    limit: string;
    days: string;
}

export type LineProblem = 'limit' | 'days';

export function draftFor(
    contract: {
        id: string;
        number: string;
        name?: string | null;
        creditLimit?: string | null;
        debtDaysLimit?: number | null;
    },
    counterpartyName: string,
): ContractLineDraft {
    return {
        contractId: contract.id,
        number: contract.number,
        name: contract.name ?? '',
        counterpartyName,
        currentLimit: contract.creditLimit ?? null,
        currentDays: contract.debtDaysLimit ?? null,
        limit: contract.creditLimit == null ? '' : String(Number(contract.creditLimit)),
        days: contract.debtDaysLimit == null ? '' : String(contract.debtDaysLimit),
    };
}

export const lineLimitChanged = (l: ContractLineDraft): boolean =>
    l.limit.trim() !== '' &&
    (l.currentLimit === null || Number(l.limit) !== Number(l.currentLimit));
export const lineDaysChanged = (l: ContractLineDraft): boolean =>
    l.days.trim() !== '' && (l.currentDays === null || Number(l.days) !== l.currentDays);

export function lineProblems(l: ContractLineDraft): LineProblem[] {
    const out: LineProblem[] = [];
    if (l.limit.trim() !== '' && !validLimit(l.limit)) out.push('limit');
    if (l.days.trim() !== '' && !validDays(l.days)) out.push('days');
    return out;
}

// A line that changes nothing is left out; only the figures that differ are sent.
export function buildContractLines(lines: ContractLineDraft[]): PartnerCreditContractLineInput[] {
    return lines
        .filter(l => lineProblems(l).length === 0 && (lineLimitChanged(l) || lineDaysChanged(l)))
        .map(l => ({
            contractId: l.contractId,
            requestedLimit: lineLimitChanged(l) ? l.limit.trim() : null,
            requestedTermDays: lineDaysChanged(l) ? Number(l.days) : null,
        }));
}

export const linesHaveProblems = (lines: ContractLineDraft[]): boolean =>
    lines.some(l => lineProblems(l).length > 0);
