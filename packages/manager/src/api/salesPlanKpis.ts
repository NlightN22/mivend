import { adminApi } from './client';
import {
    CreateSalesPlanKpiDocument,
    SalesPlanKpisDocument,
    SalesPlanVersionKpisDocument,
    SetSalesPlanKpiActiveDocument,
    UpdateSalesPlanKpiDocument,
    type SalesPlanKpiFieldsFragment,
    type SalesPlanVersionKpisQuery,
} from './generated/graphql';
import { asDateTime, monthEnd, monthOf, monthStart } from '../utils/salesMonths';
import type { PlanPeriod } from '../utils/salesPlanPeriod';
import { minorToInputText, parseMajorToMinor } from '../utils/salesPlanAmounts';
import { COUNT_UNIT } from '../utils/salesPlanCount';
import { WEIGHT_UNIT } from '../utils/salesPlanWeight';

export type SalesPlanKpi = SalesPlanKpiFieldsFragment;
export type VersionKpi = SalesPlanVersionKpisQuery['salesPlanVersionKpis'][number];

// The fact sources a money KPI can take; a count KPI always counts active units.
export const FACT_SOURCES = ['turnover', 'gross-profit'] as const;
export const KPI_UNITS = ['money', 'count', 'weight_kg'] as const;
export const COUNTING_UNITS = ['partner', 'delivery-point'] as const;

export async function fetchKpis(includeInactive: boolean, search = ''): Promise<SalesPlanKpi[]> {
    const data = await adminApi(SalesPlanKpisDocument, {
        includeInactive,
        search: search.trim() || undefined,
    });
    return data.salesPlanKpis;
}

export async function fetchVersionKpis(versionId: string): Promise<VersionKpi[]> {
    return (await adminApi(SalesPlanVersionKpisDocument, { versionId })).salesPlanVersionKpis;
}

export interface KpiDraft {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string;
    // Count KPIs: the amount threshold as typed, empty = any positive net shipment.
    threshold: string;
    countingUnit: string;
    // One set code per dimension, empty = no filter on it.
    setCodes: string[];
    validFromMonth: string;
    validToMonth: string;
}

export function kpiInput(draft: KpiDraft): {
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    countThresholdAmount: number | null;
    countingUnit: string | null;
    filters: { setCode: string }[];
    validFrom: string | null;
    validTo: string | null;
} {
    const count = draft.unit === COUNT_UNIT;
    const weight = draft.unit === WEIGHT_UNIT;
    return {
        name: draft.name.trim(),
        unit: draft.unit,
        additive: weight || (!count && draft.additive),
        factSource: count ? 'activeUnits' : weight ? 'sold-weight' : draft.factSource || null,
        countThresholdAmount:
            count && draft.threshold.trim() ? parseMajorToMinor(draft.threshold) : null,
        countingUnit: count ? draft.countingUnit : null,
        filters: draft.setCodes.filter(Boolean).map(setCode => ({ setCode })),
        validFrom: draft.validFromMonth ? asDateTime(monthStart(draft.validFromMonth)) : null,
        validTo: draft.validToMonth ? asDateTime(monthEnd(draft.validToMonth)) : null,
    };
}

export const draftOf = (kpi: SalesPlanKpi): KpiDraft => ({
    code: kpi.code,
    name: kpi.name,
    unit: kpi.unit,
    additive: kpi.additive,
    factSource: kpi.factSource ?? '',
    threshold: kpi.count?.thresholdAmount
        ? minorToInputText(Number(kpi.count.thresholdAmount))
        : '',
    countingUnit: kpi.count?.countingUnit ?? 'counterparty',
    setCodes: kpi.filters.map(f => f.setCode),
    validFromMonth: kpi.validFrom ? monthOf(kpi.validFrom) : '',
    validToMonth: kpi.validTo ? monthOf(kpi.validTo) : '',
});

export async function createKpi(draft: KpiDraft): Promise<SalesPlanKpi> {
    return (await adminApi(CreateSalesPlanKpiDocument, { input: kpiInput(draft) }))
        .createSalesPlanKpi;
}

export async function updateKpi(draft: KpiDraft): Promise<SalesPlanKpi> {
    const data = await adminApi(UpdateSalesPlanKpiDocument, {
        code: draft.code,
        input: kpiInput(draft),
    });
    return data.updateSalesPlanKpi;
}

export async function setKpiActive(code: string, active: boolean): Promise<SalesPlanKpi> {
    return (await adminApi(SetSalesPlanKpiActiveDocument, { code, active })).setSalesPlanKpiActive;
}

// A KPI is offered for a plan period when its validity overlaps the period (open ends count as open).
export function kpiValidFor(kpi: SalesPlanKpi, period: PlanPeriod): boolean {
    const from = kpi.validFrom ? kpi.validFrom.slice(0, 10) : '';
    const to = kpi.validTo ? kpi.validTo.slice(0, 10) : '';
    return (!from || from <= period.end) && (!to || to >= period.start);
}
