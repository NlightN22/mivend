import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territories.transfers.columns.${field}`);

export function buildTransferColumns(products: boolean): AdvancedDataTableColumn[] {
    const plain = (field: string, width: number, priority: number): AdvancedDataTableColumn => ({
        field,
        header: col(field),
        width,
        minWidth: 90,
        priority,
        filterConfig: NOT_FILTERED,
    });
    return [
        { ...plain('number', 130, 10), required: true, mobile: { primary: true } },
        plain('route', 260, 9),
        { ...plain('count', 130, 6), header: col(products ? 'products' : 'count') },
        plain('effectiveDate', 150, 7),
        plain('status', 120, 8),
        plain('approval', 150, 5),
        plain('actions', 130, 4),
    ];
}
