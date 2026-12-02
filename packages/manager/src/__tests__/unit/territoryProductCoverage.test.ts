import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildProductViolationColumns } from '../../components/territories/productViolationColumns';
import {
    VIOLATION_SORT_FIELDS,
    formatShare,
    toViolationOptions,
    violationStatusKey,
    violationTypeKey,
} from '../../api/territoryProductCoverage';

const columns = toFilterColumns(buildProductViolationColumns());

describe('product violations list mapping', () => {
    it('sends nothing for the blank state', () => {
        expect(toViolationOptions([], columns)).toEqual({ filter: {} });
    });

    it('maps the type, status and territory pickers to server fields', () => {
        const { filter } = toViolationOptions(
            [
                { columnKey: 'type', operator: 'in', value: ['overlap'] },
                { columnKey: 'status', operator: 'in', value: ['open'] },
                { columnKey: 'territory', operator: 'in', value: ['4'] },
            ] as never,
            columns,
        );
        expect(JSON.stringify(filter)).toContain('"type":{"in":["overlap"]}');
        expect(JSON.stringify(filter)).toContain('"status":{"in":["open"]}');
        expect(JSON.stringify(filter)).toContain('"territoryId":{"in":["4"]}');
    });

    it('sorts only by columns the server allows', () => {
        const sortable = buildProductViolationColumns().flatMap(c =>
            c.sortField ? [c.sortField] : [],
        );
        expect(sortable.every(field => VIOLATION_SORT_FIELDS.includes(field))).toBe(true);
    });

    it('falls back to an unknown label for a code the portal does not know', () => {
        expect(violationTypeKey('overlap')).toBe('overlap');
        expect(violationTypeKey('new_kind')).toBe('unknown');
        expect(violationStatusKey('resolved')).toBe('resolved');
        expect(violationStatusKey('x')).toBe('unknown');
    });

    it('shows no share when there are no pairs', () => {
        expect(formatShare(null)).toBe('—');
        expect(formatShare(0.98765)).toBe('98.8%');
    });
});
