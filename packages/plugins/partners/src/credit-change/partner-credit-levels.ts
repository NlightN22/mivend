export type LevelViolationCode =
    | 'CONTRACT_AMOUNT_ABOVE_COUNTERPARTY'
    | 'CONTRACT_DAYS_ABOVE_COUNTERPARTY'
    | 'COUNTERPARTY_AMOUNT_ABOVE_PARTNER'
    | 'COUNTERPARTY_DAYS_ABOVE_PARTNER'
    | 'PARTNER_AMOUNT_REQUIRED'
    | 'PARTNER_TERM_REQUIRED';

export interface LevelContract {
    id: number;
    counterpartyId: number;
    name: string;
    isActive: boolean;
    isMain: boolean;
    nonCredit: boolean;
    controlledIndividually: boolean;
    limitMinor: number;
    debtDays: number;
}

export interface ContractFigureRequest {
    contractId: number;
    limitMinor?: number;
    debtDays?: number;
}

export interface PartnerFigures {
    amountMinor: number | null;
    termDays: number | null;
}

export interface UntouchedLevels {
    poolsMinor: number;
    maxDays: number;
}

export interface CounterpartyOutcome {
    counterpartyId: number;
    current: { poolMinor: number; days: number };
    requested: { poolMinor: number; days: number };
}

export interface LevelViolation {
    code: LevelViolationCode;
    figure: 'amount' | 'days';
    subject: string;
    exceededBy: number;
    message: string;
}

const inPool = (c: LevelContract): boolean =>
    c.isActive && !c.nonCredit && !c.controlledIndividually;

function figuresOf(contracts: LevelContract[]): { poolMinor: number; days: number } {
    const main = contracts.find(c => c.isMain && c.isActive && !c.nonCredit);
    return {
        poolMinor: contracts.filter(inPool).reduce((sum, c) => sum + c.limitMinor, 0),
        days: main?.debtDays ?? 0,
    };
}

function applied(contracts: LevelContract[], requests: ContractFigureRequest[]): LevelContract[] {
    const byId = new Map(requests.map(r => [r.contractId, r]));
    return contracts.map(c => {
        const r = byId.get(c.id);
        return r
            ? { ...c, limitMinor: r.limitMinor ?? c.limitMinor, debtDays: r.debtDays ?? c.debtDays }
            : c;
    });
}

// A figure is judged when the request touches it or the level above it; a lower level never exceeds the upper one, for the amount and for the days.
export function evaluateThreeLevels(input: {
    contracts: LevelContract[];
    requests: ContractFigureRequest[];
    untouched: UntouchedLevels;
    partnerNow: PartnerFigures;
    partnerRequested: PartnerFigures;
}): { violations: LevelViolation[]; counterparties: CounterpartyOutcome[] } {
    const { contracts, requests, untouched, partnerNow, partnerRequested } = input;
    const next = applied(contracts, requests);
    const listed = new Set(requests.map(r => r.contractId));
    const ids = [...new Set(contracts.map(c => c.counterpartyId))];
    const violations: LevelViolation[] = [];
    const counterparties: CounterpartyOutcome[] = ids.map(counterpartyId => {
        const own = (list: LevelContract[]): LevelContract[] =>
            list.filter(c => c.counterpartyId === counterpartyId);
        const current = figuresOf(own(contracts));
        const requested = figuresOf(own(next));
        for (const c of own(next).filter(x => x.isActive && !x.nonCredit)) {
            if (listed.has(c.id) && c.limitMinor > requested.poolMinor) {
                const over = c.limitMinor - requested.poolMinor;
                violations.push({
                    code: 'CONTRACT_AMOUNT_ABOVE_COUNTERPARTY',
                    figure: 'amount',
                    subject: c.name,
                    exceededBy: over / 100,
                    message: `Contract "${c.name}" would exceed the counterparty limit by ${over / 100}`,
                });
            }
            const judged = listed.has(c.id) || requested.days !== current.days;
            if (!c.isMain && judged && c.debtDays > requested.days) {
                violations.push({
                    code: 'CONTRACT_DAYS_ABOVE_COUNTERPARTY',
                    figure: 'days',
                    subject: c.name,
                    exceededBy: c.debtDays - requested.days,
                    message: `Contract "${c.name}" would exceed the counterparty term by ${c.debtDays - requested.days} days`,
                });
            }
        }
        return { counterpartyId, current, requested };
    });
    const totalNow =
        untouched.poolsMinor + counterparties.reduce((s, c) => s + c.current.poolMinor, 0);
    const totalNext =
        untouched.poolsMinor + counterparties.reduce((s, c) => s + c.requested.poolMinor, 0);
    const amountCap = partnerRequested.amountMinor;
    const maxPool = Math.max(0, ...counterparties.map(c => c.requested.poolMinor));
    const amountJudged = amountCap !== partnerNow.amountMinor || totalNext > totalNow;
    if (amountCap !== null) {
        const over = Math.max(amountJudged ? totalNext - amountCap : 0, maxPool - amountCap);
        if (over > 0) {
            violations.push({
                code: 'COUNTERPARTY_AMOUNT_ABOVE_PARTNER',
                figure: 'amount',
                subject: 'partner',
                exceededBy: over / 100,
                message: `The counterparty limits would exceed the partner amount by ${over / 100}`,
            });
        }
    }
    const dayCap = partnerRequested.termDays;
    if (dayCap !== null) {
        const termChanged = dayCap !== partnerNow.termDays;
        const worst = Math.max(
            termChanged ? untouched.maxDays : 0,
            ...counterparties.map(c => c.requested.days),
        );
        if (worst > dayCap) {
            violations.push({
                code: 'COUNTERPARTY_DAYS_ABOVE_PARTNER',
                figure: 'days',
                subject: 'partner',
                exceededBy: worst - dayCap,
                message: `A counterparty term would exceed the partner term by ${worst - dayCap} days`,
            });
        }
    }
    return { violations, counterparties };
}
