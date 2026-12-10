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
}

export interface ContractLimitRequest {
    contractId: number;
    limitMinor?: number;
    debtDays?: number;
}

export interface PartnerCaps {
    name: string;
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
    cap: number;
    requested: number;
    exceededBy: number;
    message: string;
}

export interface CounterpartyFigures {
    poolMinor: number;
    debtDays: number;
}

const SAME_REQUEST = 'the higher level must be changed in the same request';
const PARTNER_PENDING = 'a partner level change cannot be sent yet';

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
        .filter(c => c.isActive && !c.controlledIndividually)
        .reduce((sum, c) => sum + c.limitMinor, 0);
}

export function counterpartyFigures(contracts: ContractLimitState[]): CounterpartyFigures {
    const main = contracts.find(c => c.isMain && c.isActive);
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
    if (partner.amountMinor !== null && after.poolMinor !== before.poolMinor) {
        const over = total - partner.amountMinor;
        if (over > 0) {
            out.push({
                code: 'PARTNER_AMOUNT_EXCEEDED',
                capLevel: 'partner',
                subjectLevel: 'counterparty',
                subjectName: partner.name,
                figure: 'amount',
                cap: minorToNumber(partner.amountMinor),
                requested: minorToNumber(total),
                exceededBy: minorToNumber(over),
                message: `The limits of the partner's counterparties would total ${minorToNumber(total)}, above the partner amount ${minorToNumber(partner.amountMinor)} by ${minorToNumber(over)}; ${SAME_REQUEST}, ${PARTNER_PENDING}`,
            });
        }
    }
    const over = partner.termDays === null ? 0 : after.debtDays - partner.termDays;
    if (over > 0 && after.debtDays !== before.debtDays) {
        out.push({
            code: 'PARTNER_TERM_EXCEEDED',
            capLevel: 'partner',
            subjectLevel: 'counterparty',
            subjectName: partner.name,
            figure: 'days',
            cap: partner.termDays ?? 0,
            requested: after.debtDays,
            exceededBy: over,
            message: `The counterparty term would be ${after.debtDays} days, above the partner term ${partner.termDays} by ${over} days; ${SAME_REQUEST}, ${PARTNER_PENDING}`,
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
    const mainBefore = current.find(c => c.isMain && c.isActive)?.debtDays ?? 0;
    const mainAfter = counterpartyFigures(next).debtDays;
    const touched = new Set(requests.filter(r => r.debtDays !== undefined).map(r => r.contractId));
    return next
        .filter(c => c.isActive && !c.isMain)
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
