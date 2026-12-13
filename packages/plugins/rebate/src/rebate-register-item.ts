import { progressOf, type RebateScaleStep } from './rebate-scale';

export interface AgreementRow {
    uuid: string;
    number: string;
    partnerUuid: string;
    partnerId: string | null;
    partnerName: string | null;
    responsibleAdministratorId: string | null;
    status: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    scale: RebateScaleStep[];
    goalAmount: number | null;
    factBase: number | null;
    lastSettlementNumber: string | null;
    lastSettlementPeriodFrom: string | null;
    lastSettlementPeriodTo: string | null;
    lastSettlementAmount: number | null;
}

// No accrual slice yet means the rate, step and goal are unknown, never zero.
export function toAgreementItem(row: AgreementRow): Record<string, unknown> {
    const { scale, goalAmount, factBase, ...shown } = row;
    const progress = factBase === null ? null : progressOf(scale, factBase, goalAmount);
    return {
        ...shown,
        factBase,
        currentRatePercent: progress?.ratePercent ?? null,
        currentStep: progress?.currentStep ?? null,
        goalPercent: progress?.goalPercent ?? null,
    };
}
