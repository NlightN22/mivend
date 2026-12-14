import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../../utils/lazyLabels';

type Spec = [field: string, width: number, priority: number, sortable: boolean];

const SPECS: Spec[] = [
    ['number', 120, 10, true],
    ['name', 240, 9, true],
    ['status', 130, 8, true],
    ['enforcement', 160, 7, false],
    ['version', 90, 5, true],
    ['validFrom', 120, 6, true],
    ['validTo', 120, 6, true],
];

export const POLICY_COLUMNS: AdvancedDataTableColumn[] = SPECS.map(
    ([field, width, priority, sortable]) => ({
        field,
        get header() {
            return tr(`commercialPolicies.column.${field}`);
        },
        width,
        priority,
        minWidth: Math.min(width, 100),
        required: field === 'number',
        sortField: sortable ? field : undefined,
        filterConfig: { type: 'none' },
        mobile: field === 'number' ? { primary: true } : {},
    }),
);
