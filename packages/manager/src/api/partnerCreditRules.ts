import type { PartnerCreditChangeInput } from './generated/graphql';
import { validDays, validLimit } from './contractLimitRules';
import type { PartnerCreditRequestView } from './partnerCreditChange';
import {
    buildContractLines,
    linesHaveProblems,
    type ContractLineDraft,
} from './partnerCreditLines';

export interface PartnerCreditForm {
    amount: string;
    days: string;
}

export interface PartnerCreditCurrent {
    amount: string | null;
    termDays: number | null;
}

export function formFor(current: PartnerCreditCurrent): PartnerCreditForm {
    return {
        amount: current.amount === null ? '' : String(Number(current.amount)),
        days: current.termDays === null ? '' : String(current.termDays),
    };
}

export const amountChanged = (f: PartnerCreditForm, c: PartnerCreditCurrent): boolean =>
    f.amount.trim() !== '' && (c.amount === null || Number(f.amount) !== Number(c.amount));
export const daysChanged = (f: PartnerCreditForm, c: PartnerCreditCurrent): boolean =>
    f.days.trim() !== '' && (c.termDays === null || Number(f.days) !== c.termDays);

// Figures handed over in the card's address, for a request started elsewhere.
export function prefillFromQuery(
    query: Record<string, unknown>,
): Partial<PartnerCreditForm> | null {
    const out: Partial<PartnerCreditForm> = {};
    if (typeof query.creditAmount === 'string') out.amount = query.creditAmount;
    if (typeof query.creditDays === 'string') out.days = query.creditDays;
    return Object.keys(out).length ? out : null;
}

export function contractFromQuery(query: Record<string, unknown>): string | null {
    return typeof query.creditContract === 'string' && query.creditContract
        ? query.creditContract
        : null;
}

export type FormProblem = 'amount' | 'days';

export function formProblems(f: PartnerCreditForm): FormProblem[] {
    const out: FormProblem[] = [];
    if (f.amount.trim() !== '' && !validLimit(f.amount)) out.push('amount');
    if (f.days.trim() !== '' && !validDays(f.days)) out.push('days');
    return out;
}

// Only a figure that differs is sent; null when nothing valid changed.
export function buildPartnerCreditInput(
    partnerId: string,
    f: PartnerCreditForm,
    c: PartnerCreditCurrent,
    justification: string | null,
    lines: ContractLineDraft[] = [],
): PartnerCreditChangeInput | null {
    if (formProblems(f).length > 0 || linesHaveProblems(lines)) return null;
    const amount = amountChanged(f, c);
    const days = daysChanged(f, c);
    const contractLines = buildContractLines(lines);
    if (!amount && !days && contractLines.length === 0) return null;
    return {
        partnerId,
        requestedAmount: amount ? f.amount.trim() : null,
        requestedTermDays: days ? Number(f.days) : null,
        ...(contractLines.length ? { contractLines } : {}),
        justification,
    };
}

const KNOWN = ['PARTNER_RETIRED', 'BASELINE_CHANGED', 'CAP_EXCEEDED', 'CONTRACT_MISSING'];

export interface StalePart {
    key: string;
    excess: number | null;
    money: boolean;
    contractNumber?: string | null;
}

// Null for a code this client does not know: the stored English text is shown instead.
export function partnerStaleParts(
    request: Pick<PartnerCreditRequestView, 'statusReasonCode' | 'statusReasonFacts'>,
): StalePart[] | null {
    const code = request.statusReasonCode;
    if (!code || !KNOWN.includes(code)) return null;
    if (code === 'PARTNER_RETIRED') {
        return [
            { key: 'partners.credit.change.stale.PARTNER_RETIRED', excess: null, money: false },
        ];
    }
    if (code === 'CONTRACT_MISSING') {
        const fact = request.statusReasonFacts?.[0];
        return [
            {
                key: 'partners.credit.change.stale.CONTRACT_MISSING',
                excess: null,
                money: false,
                contractNumber: fact?.contractNumber ?? null,
            },
        ];
    }
    if (!request.statusReasonFacts?.length) return null;
    return request.statusReasonFacts.map(f => ({
        key:
            code === 'CAP_EXCEEDED' && f.exceededBy === null
                ? 'partners.credit.change.stale.CAP_EXCEEDED.hidden'
                : `partners.credit.change.stale.${code}.${f.figure}`,
        excess: f.exceededBy,
        money: f.figure === 'amount',
    }));
}
