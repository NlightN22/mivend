import { parseMajorToMinor } from './salesPlanAmounts';
import { isCountKpi, isPointsKpi, parseCount } from './salesPlanCount';
import { isWeightKpi, parseKilograms } from './salesPlanWeight';

type KpiLike = { unit: string; additive?: boolean; count?: { countingUnit: string } | null };

// Stored amounts: minor money units, grams, whole counts; what is typed is in the KPI's own unit.
export function parseKpiAmount(kpi: KpiLike, text: string): number | null {
    if (isWeightKpi(kpi)) return parseKilograms(text);
    return isCountKpi(kpi) ? parseCount(text) : parseMajorToMinor(text);
}

// Summed up the hierarchy: additive KPIs and counts of active units (one KPI is one slice of one month).
export const isSummableKpi = (kpi: KpiLike): boolean => kpi.additive === true || isCountKpi(kpi);

export interface UnitLabels {
    currency: string;
    kg: string;
    partners: string;
    points: string;
}

export function kpiUnitSuffix(kpi: KpiLike, labels: UnitLabels): string {
    if (isWeightKpi(kpi)) return labels.kg;
    if (isCountKpi(kpi)) return isPointsKpi(kpi) ? labels.points : labels.partners;
    return labels.currency;
}
