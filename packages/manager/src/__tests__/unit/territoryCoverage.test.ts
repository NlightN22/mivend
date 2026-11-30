import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildUnassignedColumns } from '../../components/territories/unassignedColumns';
import { UNASSIGNED_SORT_FIELDS, toUnassignedOptions } from '../../api/territoryCoverage';

const columns = toFilterColumns(buildUnassignedColumns());

describe('coverage list mapping', () => {
    it('sends nothing for the blank state and trims the search', () => {
        expect(toUnassignedOptions('  ', [], columns)).toEqual({ filter: {}, search: undefined });
        expect(toUnassignedOptions(' north ', [], columns).search).toBe('north');
    });

    it('sorts only by columns the server allows', () => {
        const sortable = buildUnassignedColumns().flatMap(c => (c.sortField ? [c.sortField] : []));
        expect(sortable.every(field => UNASSIGNED_SORT_FIELDS.includes(field))).toBe(true);
    });
});
