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

export type SalesPlanKpi = SalesPlanKpiFieldsFragment;
export type VersionKpi = SalesPlanVersionKpisQuery['salesPlanVersionKpis'][number];

// The only fact source today; a KPI without one has no fact yet.
export const FACT_SOURCES = ['turnover'] as const;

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
    additive: boolean;
    factSource: string;
    // One set code per dimension, empty = no filter on it.
    setCodes: string[];
    validFromMonth: string;
    validToMonth: string;
}

export function kpiInput(draft: KpiDraft): {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    filters: { setCode: string }[];
    validFrom: string | null;
    validTo: string | null;
} {
    return {
        code: draft.code.trim(),
        name: draft.name.trim(),
        unit: 'money',
        additive: draft.additive,
        factSource: draft.factSource || null,
        filters: draft.setCodes.filter(Boolean).map(setCode => ({ setCode })),
        validFrom: draft.validFromMonth ? asDateTime(monthStart(draft.validFromMonth)) : null,
        validTo: draft.validToMonth ? asDateTime(monthEnd(draft.validToMonth)) : null,
    };
}

export const draftOf = (kpi: SalesPlanKpi): KpiDraft => ({
    code: kpi.code,
    name: kpi.name,
    additive: kpi.additive,
    factSource: kpi.factSource ?? '',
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
