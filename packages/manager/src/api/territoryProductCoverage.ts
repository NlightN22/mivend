import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type {
    FilterColumn,
    FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    RecheckTerritoryProductCoverageDocument,
    TerritoryProductCoverageDocument,
    TerritoryProductViolationsDocument,
    type TerritoryProductCoverageQuery,
    type TerritoryProductViolationListOptions,
    type TerritoryProductViolationsQuery,
} from './generated/graphql';

export type ProductCoverage = TerritoryProductCoverageQuery['territoryProductCoverage'];
export type ProductViolation =
    TerritoryProductViolationsQuery['territoryProductViolations']['items'][number];

export const VIOLATION_TYPES = ['overlap', 'lost', 'over_limit', 'gain'] as const;
export const VIOLATION_STATUSES = ['open', 'resolved'] as const;
export const VIOLATION_SORT_FIELDS = ['detectedAt', 'type', 'productCount'];

export type ViolationTypeCode = (typeof VIOLATION_TYPES)[number];

const OPEN_COUNTERS = {
    overlap: 'openOverlap',
    lost: 'openLost',
    over_limit: 'openOverLimit',
    gain: 'openGain',
} as const;

export const openCount = (coverage: ProductCoverage, type: ViolationTypeCode): number =>
    coverage[OPEN_COUNTERS[type]];

// Unknown codes from a newer server fall back to the raw code, never to a wrong label.
export const violationTypeKey = (type: string): string =>
    (VIOLATION_TYPES as readonly string[]).includes(type) ? type : 'unknown';

export const violationStatusKey = (status: string): string =>
    (VIOLATION_STATUSES as readonly string[]).includes(status) ? status : 'unknown';

export const VIOLATION_STATUS_VARIANT = { open: 'warning', resolved: 'success' } as const;

export function toViolationOptions(
    conditions: FilterCondition[],
    columns: FilterColumn[],
): Pick<TerritoryProductViolationListOptions, 'filter'> {
    return { filter: toVendureFilter(conditions, columns) };
}

export async function fetchProductCoverage(): Promise<ProductCoverage> {
    return (await adminApi(TerritoryProductCoverageDocument)).territoryProductCoverage;
}

export async function fetchProductViolations(
    options: TerritoryProductViolationListOptions,
): Promise<{ items: ProductViolation[]; totalItems: number }> {
    return (await adminApi(TerritoryProductViolationsDocument, { options }))
        .territoryProductViolations;
}

export async function recheckProductCoverage(territoryId: string): Promise<void> {
    await adminApi(RecheckTerritoryProductCoverageDocument, { territoryId });
}

export const formatShare = (share: number | null): string =>
    share === null ? '—' : `${(share * 100).toFixed(1)}%`;
