export type LimitLevel = 'partner' | 'counterparty' | 'contract';
export type LimitFigure = 'amount' | 'days';

export interface ContractLimitState {
    id: number;
    erpId: string | null;
    name: string;
    isActive: boolean;
    controlledIndividually: boolean;
    limitMinor: number;
    debtDays: number;
    isMain: boolean;
    // Its contract type is configured as outside the credit figures.
    nonCredit?: boolean;
    finished?: boolean;
}

export interface ContractLimitRequest {
    contractId: number;
    limitMinor?: number;
    debtDays?: number;
}

export interface PartnerCaps {
    partnerId: number;
    amountMinor: number | null;
    termDays: number | null;
    otherCounterpartiesMinor: number;
}

export type ViolationCode =
    | 'PARTNER_AMOUNT_EXCEEDED'
    | 'PARTNER_TERM_EXCEEDED'
    | 'COUNTERPARTY_DAYS_EXCEEDED';

export interface LimitViolation {
    code: ViolationCode;
    capLevel: LimitLevel;
    subjectLevel: LimitLevel;
    subjectName: string;
    figure: LimitFigure;
    cap: number | null;
    requested: number | null;
    exceededBy: number;
    message: string;
}

export interface CounterpartyFigures {
    poolMinor: number;
    debtDays: number;
}

const SAME_REQUEST = 'the higher level must be changed in the same request';
const PARTNER_NEUTRAL = 'partner';
const PARTNER_FIRST = 'the partner figures are raised first by a partner credit change request';

export function parseLimitMinor(value: string | null): number {
    return value !== null && /^[0-9]+(\.[0-9]+)?$/.test(value)
        ? Math.round(Number(value) * 100)
        : 0;
}

export function minorToNumber(minor: number): number {
    return minor / 100;
}

export function poolOf(contracts: ContractLimitState[]): number {
    return contracts
        .filter(c => c.isActive && !c.controlledIndividually && !c.nonCredit)
        .reduce((sum, c) => sum + c.limitMinor, 0);
}

export function counterpartyFigures(contracts: ContractLimitState[]): CounterpartyFigures {
    const main = contracts.find(c => c.isMain && c.isActive && !c.nonCredit);
    return { poolMinor: poolOf(contracts), debtDays: main?.debtDays ?? 0 };
}

export function applyRequests(
    contracts: ContractLimitState[],
    requests: ContractLimitRequest[],
): ContractLimitState[] {
    const byId = new Map(requests.map(r => [r.contractId, r]));
    return contracts.map(c => {
        const r = byId.get(c.id);
        return r
            ? { ...c, limitMinor: r.limitMinor ?? c.limitMinor, debtDays: r.debtDays ?? c.debtDays }
            : c;
    });
}

function partnerViolations(
    before: CounterpartyFigures,
    after: CounterpartyFigures,
    partner: PartnerCaps | null,
): LimitViolation[] {
    if (!partner) return [];
    const out: LimitViolation[] = [];
    const total = partner.otherCounterpartiesMinor + after.poolMinor;
    if (partner.amountMinor !== null && after.poolMinor > before.poolMinor) {
        const over = total - partner.amountMinor;
        if (over > 0) {
            out.push({
                code: 'PARTNER_AMOUNT_EXCEEDED',
                capLevel: 'partner',
                subjectLevel: 'counterparty',
                subjectName: PARTNER_NEUTRAL,
                figure: 'amount',
                cap: null,
                requested: null,
                exceededBy: minorToNumber(over),
                message: `The limits of the partner's counterparties would exceed the partner amount by ${minorToNumber(over)}; ${PARTNER_FIRST}`,
            });
        }
    }
    const over = partner.termDays === null ? 0 : after.debtDays - partner.termDays;
    if (over > 0 && after.debtDays > before.debtDays) {
        out.push({
            code: 'PARTNER_TERM_EXCEEDED',
            capLevel: 'partner',
            subjectLevel: 'counterparty',
            subjectName: PARTNER_NEUTRAL,
            figure: 'days',
            cap: null,
            requested: null,
            exceededBy: over,
            message: `The counterparty term would exceed the partner term by ${over} days; ${PARTNER_FIRST}`,
        });
    }
    return out;
}

// A contract's days may not exceed the counterparty's (the main contract's); only figures the request touches are judged.
function daysViolations(
    current: ContractLimitState[],
    next: ContractLimitState[],
    requests: ContractLimitRequest[],
): LimitViolation[] {
    const mainBefore = counterpartyFigures(current).debtDays;
    const mainAfter = counterpartyFigures(next).debtDays;
    const touched = new Set(requests.filter(r => r.debtDays !== undefined).map(r => r.contractId));
    return next
        .filter(c => c.isActive && !c.isMain && !c.nonCredit)
        .filter(c => mainAfter !== mainBefore || touched.has(c.id))
        .filter(c => c.debtDays > mainAfter)
        .map(c => ({
            code: 'COUNTERPARTY_DAYS_EXCEEDED' as const,
            capLevel: 'counterparty' as const,
            subjectLevel: 'contract' as const,
            subjectName: c.name,
            figure: 'days' as const,
            cap: mainAfter,
            requested: c.debtDays,
            exceededBy: c.debtDays - mainAfter,
            message: `Contract "${c.name}" would have ${c.debtDays} days, above the counterparty term ${mainAfter} (the main contract) by ${c.debtDays - mainAfter} days; ${SAME_REQUEST}`,
        }));
}

export function evaluateLimitChange(
    contracts: ContractLimitState[],
    requests: ContractLimitRequest[],
    partner: PartnerCaps | null,
): { violations: LimitViolation[]; next: ContractLimitState[] } {
    const next = applyRequests(contracts, requests);
    const violations = [
        ...partnerViolations(counterpartyFigures(contracts), counterpartyFigures(next), partner),
        ...daysViolations(contracts, next, requests),
    ];
    return { violations, next };
}
