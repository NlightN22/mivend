import { ASSORTMENT_METRIC } from './rebate-assortment';
import { GROWTH_METRIC } from './rebate-growth';
import { progressOf, type RebateScaleStep } from './rebate-scale';

export interface AgreementRow {
    uuid: string;
    number: string;
    partnerUuid: string;
    partnerId: string | null;
    partnerName: string | null;
    status: string;
    metric: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    scale: RebateScaleStep[];
    goalAmount: number | null;
    commitmentKind: string | null;
    commitmentTarget: number | null;
    commitmentCurrency: string | null;
    commitmentConsumed: number | null;
    commitmentState: string | null;
    factBase: number | null;
    expectedBonus: number | null;
    lastSettlementNumber: string | null;
    lastSettlementPeriodFrom: string | null;
    lastSettlementPeriodTo: string | null;
    lastSettlementAmount: number | null;
}

export interface RegisterOwner {
    responsibleId: string | null;
    responsibleName: string | null;
}

interface RegisterGoal {
    goalKind: 'amount' | 'volume' | null;
    goalValue: number | null;
    goalCurrency: string | null;
}

const NO_GOAL: RegisterGoal = { goalKind: null, goalValue: null, goalCurrency: null };
const UNREAD_STATES = ['UNAVAILABLE', 'STALE'];

// A typed goal is money in minor units; a commitment keeps major units (money) or a quantity.
function goalOf(row: AgreementRow): RegisterGoal {
    if (row.goalAmount !== null)
        return { goalKind: 'amount', goalValue: row.goalAmount, goalCurrency: row.currency };
    if (row.commitmentTarget === null) return NO_GOAL;
    if (row.commitmentKind === 'volume')
        return { goalKind: 'volume', goalValue: row.commitmentTarget, goalCurrency: null };
    if (!row.commitmentCurrency) return NO_GOAL;
    return {
        goalKind: 'amount',
        goalValue: Math.round(row.commitmentTarget * 100),
        goalCurrency: row.commitmentCurrency,
    };
}

// Figures of an unread or stale source are old, so the fulfilment is unknown.
function commitmentPercent(row: AgreementRow): number | null {
    const { commitmentTarget: target, commitmentConsumed: consumed, commitmentState: state } = row;
    if (!target || consumed === null || state === null || UNREAD_STATES.includes(state))
        return null;
    return Math.min(100, Math.floor((consumed * 100) / target));
}

const COMPUTATION_ONLY = [
    'scale',
    'goalAmount',
    'commitmentKind',
    'commitmentTarget',
    'commitmentCurrency',
    'commitmentConsumed',
    'commitmentState',
];

// No accrual slice yet means the rate, step and bonus are unknown, never zero.
export function toAgreementItem(row: AgreementRow, owner?: RegisterOwner): Record<string, unknown> {
    const { scale, goalAmount } = row;
    const shown: Record<string, unknown> = { ...row };
    for (const key of COMPUTATION_ONLY) delete shown[key];
    // Turnover alone says nothing about an assortment condition, so its rate and step stay unknown here; a growth one waits for its base.
    const unread =
        row.factBase === null || row.metric === ASSORTMENT_METRIC || row.metric === GROWTH_METRIC;
    const progress = unread ? null : progressOf(scale, row.factBase as number, goalAmount);
    return {
        ...shown,
        ...goalOf(row),
        currentRatePercent: progress?.ratePercent ?? null,
        currentStep: progress?.currentStep ?? null,
        goalPercent: goalAmount !== null ? (progress?.goalPercent ?? null) : commitmentPercent(row),
        responsibleId: owner?.responsibleId ?? null,
        responsibleName: owner?.responsibleName ?? null,
    };
}
