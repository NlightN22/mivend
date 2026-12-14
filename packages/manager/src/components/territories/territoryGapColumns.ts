import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';

const NOT_FILTERED = { type: 'none' } as const;
const NUMBER_OPS = ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] as const;
const gap = (field: string): string => tr(`territoryGaps.gaps.columns.${field}`);
const overlap = (field: string): string => tr(`territoryGaps.overlaps.columns.${field}`);

export function buildPartnerGapColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'partner',
            header: gap('partner'),
            sortField: 'partnerName',
            width: 320,
            minWidth: 180,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'partnerName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
            mobile: { primary: true },
        },
        {
            field: 'channel',
            header: gap('channel'),
            width: 200,
            minWidth: 140,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('salesChannel', { serverField: 'channelId', nullable: false }),
        },
        {
            field: 'inTerritory',
            header: gap('inTerritory'),
            width: 180,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'boolean',
        },
        {
            field: 'products',
            header: gap('products'),
            sortField: 'uncovered',
            width: 180,
            minWidth: 130,
            priority: 9,
            align: 'end',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterField: 'uncovered',
            filterOperators: [...NUMBER_OPS],
            mobile: { badge: true },
        },
    ];
}

export function buildOverlapColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'territory',
            header: overlap('territory'),
            sortField: 'territoryName',
            width: 240,
            minWidth: 160,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'territoryName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
            mobile: { primary: true },
        },
        {
            field: 'otherTerritory',
            header: overlap('otherTerritory'),
            width: 240,
            minWidth: 160,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'otherTerritoryName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        {
            field: 'channel',
            header: overlap('channel'),
            width: 180,
            minWidth: 120,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...entityFilter('salesChannel', { serverField: 'channelId', nullable: false }),
        },
        {
            field: 'partner',
            header: overlap('partner'),
            sortField: 'partners',
            width: 260,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterField: 'partners',
            filterOperators: [...NUMBER_OPS],
        },
        {
            field: 'products',
            header: overlap('products'),
            sortField: 'products',
            width: 150,
            minWidth: 110,
            priority: 7,
            align: 'end',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterOperators: [...NUMBER_OPS],
            mobile: { badge: true },
        },
    ];
}
