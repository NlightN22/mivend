import type { RequestContext } from '@vendure/core';

import { extractStorageUnitId } from './product-ancillary-fields';
import type { UnitLookupService } from './unit-lookup.service';

const EMPTY_ERP_REF = '00000000-0000-0000-0000-000000000000';

export interface ResolvedUnitFields {
    defaultSalesUnitId: string | null;
    weightUnitId: string | null;
    sourceUnitId: string;
    unitMissing: boolean;
    unitRatioToBase: number | null;
    unitName: string | null;
    unitWeightKg: number | null;
    unitVolumeM3: number | null;
}

export function extractDefaultSalesUnitId(payload: Record<string, unknown>): string | undefined {
    const id = payload.defaultSalesUnitId;
    return typeof id === 'string' && id !== '' && id !== EMPTY_ERP_REF ? id : undefined;
}

// The unit whose row the product event reads: the default sales unit, else the stock (base) unit.
export function extractSourceUnitId(payload: Record<string, unknown>): string | undefined {
    return extractDefaultSalesUnitId(payload) ?? extractStorageUnitId(payload) ?? undefined;
}

export function toVariantUnitCustomFields(
    fields: ResolvedUnitFields | null,
): Record<string, string | number | null> {
    return {
        defaultSalesUnitId: fields?.defaultSalesUnitId ?? null,
        weightUnitId: fields?.weightUnitId ?? null,
        unitRatioToBase: fields?.unitRatioToBase ?? null,
        unitName: fields?.unitName ?? null,
        unitWeightKg: fields?.unitWeightKg ?? null,
        unitVolumeM3: fields?.unitVolumeM3 ?? null,
    };
}

// A product without a default sales unit is sold by the base unit: only a stock unit with
// ratio 1 supplies weight and volume, and it never makes the variant a packaging one.
export async function resolveUnitFields(
    lookup: UnitLookupService,
    ctx: RequestContext,
    payload: Record<string, unknown>,
): Promise<ResolvedUnitFields | null> {
    const defaultSalesUnitId = extractDefaultSalesUnitId(payload);
    const sourceUnitId = extractSourceUnitId(payload);
    if (!sourceUnitId) return null;

    const unit = await lookup.findByEntityId(ctx, sourceUnitId);
    const base = {
        defaultSalesUnitId: defaultSalesUnitId ?? null,
        weightUnitId: defaultSalesUnitId ? null : sourceUnitId,
        sourceUnitId,
        unitRatioToBase: null,
        unitName: null,
        unitWeightKg: null,
        unitVolumeM3: null,
    };
    if (!unit) return { ...base, unitMissing: true };
    if (!defaultSalesUnitId && unit.ratioToBase !== 1) return { ...base, unitMissing: false };
    return {
        ...base,
        unitRatioToBase: unit.ratioToBase,
        unitName: defaultSalesUnitId ? unit.name : null,
        unitWeightKg: unit.weightKg,
        unitVolumeM3: unit.volumeM3,
        unitMissing: false,
    };
}
