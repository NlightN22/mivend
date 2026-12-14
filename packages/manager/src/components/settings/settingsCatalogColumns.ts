import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

type Spec = [field: string, width: number, priority: number];

const columns = (page: string, specs: Spec[], hidden: string[]): AdvancedDataTableColumn[] =>
    specs.map(([field, width, priority], index) => ({
        field,
        get header() {
            return tr(`settingsCommercial.${page}.columns.${field}`);
        },
        width,
        priority,
        minWidth: Math.min(width, 110),
        required: index === 0,
        filterConfig: { type: 'none' },
        mobile: index === 0 ? { primary: true } : { hidden: hidden.includes(field) },
    }));

export const TEMPLATE_HIDDEN = ['number', 'controlLevel', 'roles'];
export const TEMPLATE_COLUMNS = columns(
    'templates',
    [
        ['name', 260, 10],
        ['number', 130, 3],
        ['documentKinds', 220, 8],
        ['mechanics', 220, 7],
        ['status', 130, 9],
        ['version', 90, 5],
        ['controlLevel', 140, 2],
        ['roles', 180, 1],
    ],
    TEMPLATE_HIDDEN,
);

export const SLICE_HIDDEN = ['unit', 'freshness', 'maxAge', 'missingMeaning', 'version'];
export const SLICE_COLUMNS = columns(
    'slices',
    [
        ['name', 220, 10],
        ['subject', 120, 9],
        ['context', 130, 7],
        ['valueType', 120, 6],
        ['operators', 200, 5],
        ['access', 180, 4],
        ['unit', 110, 3],
        ['freshness', 140, 2],
        ['maxAge', 120, 1],
        ['missingMeaning', 180, 1],
        ['version', 90, 1],
    ],
    SLICE_HIDDEN,
);
