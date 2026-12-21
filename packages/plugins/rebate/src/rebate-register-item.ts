import { ASSORTMENT_METRIC } from './rebate-assortment';
import { FULFILMENT_METRIC } from './rebate-fulfilment';
import { GROWTH_METRIC } from './rebate-growth';
import { progressOf, type RebateScaleStep } from './rebate-scale';

export interface AgreementRow {
    uuid: string;
    number: string;
    partnerUuid: string;
    partnerId: string | null;
    partnerName: string | null;
    territoryNames: string | null;
    brandNames: string | null;
    wholeAssortment: boolean;
    status: string;
    metric: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    scale: RebateScaleStep[];
    goalAmount: number | null;
    factBase: number | null;
    volumeKg?: number | null;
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
    goalKind: 'amount' | null;
    goalValue: number | null;
    goalCurrency: string | null;
}

const NO_GOAL: RegisterGoal = { goalKind: null, goalValue: null, goalCurrency: null };
// The goal is money in minor units: the typed figure, or the target copied from the partner commitment.
function goalOf(row: AgreementRow): RegisterGoal {
    return row.goalAmount === null
        ? NO_GOAL
        : { goalKind: 'amount', goalValue: row.goalAmount, goalCurrency: row.currency };
}

const COMPUTATION_ONLY = ['scale', 'goalAmount', 'volumeKg'];

// No accrual slice yet means the rate, step and bonus are unknown, never zero.
export function toAgreementItem(row: AgreementRow, owner?: RegisterOwner): Record<string, unknown> {
    const { scale, goalAmount } = row;
    const shown: Record<string, unknown> = { ...row };
    for (const key of COMPUTATION_ONLY) delete shown[key];
    // Turnover alone says nothing about an assortment condition, so its rate and step stay unknown here; a growth one waits for its base.
    const unread =
        row.factBase === null ||
        row.metric === ASSORTMENT_METRIC ||
        row.metric === GROWTH_METRIC ||
        row.metric === FULFILMENT_METRIC;
    // A volume scale is in kilograms.
    const progress = unread
        ? null
        : progressOf(scale, row.volumeKg ?? (row.factBase as number), goalAmount);
    return {
        ...shown,
        ...goalOf(row),
        currentRatePercent: progress?.ratePercent ?? null,
        currentStep: progress?.currentStep ?? null,
        goalPercent: progress?.goalPercent ?? null,
        responsibleId: owner?.responsibleId ?? null,
        responsibleName: owner?.responsibleName ?? null,
    };
}
