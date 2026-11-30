import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territories.transfers.columns.${field}`);

export function buildTransferColumns(): AdvancedDataTableColumn[] {
    const plain = (field: string, width: number, priority: number): AdvancedDataTableColumn => ({
        field,
        header: col(field),
        width,
        minWidth: 110,
        priority,
        filterConfig: NOT_FILTERED,
    });
    return [
        { ...plain('number', 150, 10), required: true, mobile: { primary: true } },
        plain('route', 300, 9),
        plain('count', 110, 6),
        plain('effectiveDate', 150, 7),
        plain('status', 150, 8),
        plain('approval', 170, 5),
        plain('actions', 130, 4),
    ];
}
