import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildTerritoryColumns } from '../../components/territories/territoriesColumns';
import {
    BLANK_TERRITORIES_FILTERS,
    TERRITORY_SORT_FIELDS,
    territoryConditionsFromUrl,
    territoryConditionsToUrl,
    toTerritoryOptions,
} from '../../api/territoriesList';
import { CODE_PATTERN, isIsoDay, territoryStatusKey } from '../../api/territories';

const columns = toFilterColumns(buildTerritoryColumns());

describe('territories list mapping', () => {
    it('sends nothing for the blank state', () => {
        expect(toTerritoryOptions(BLANK_TERRITORIES_FILTERS, columns)).toEqual({
            filter: {},
            search: undefined,
        });
    });

    it('maps the closed chip to the stored inactive status and trims the search', () => {
        const options = toTerritoryOptions(
            { search: ' north ', view: 'closed', conditions: [] },
            columns,
        );
        expect(options.search).toBe('north');
        expect(options.filter).toEqual({ _and: [{ status: { eq: 'inactive' } }] });
    });

    it('maps the department and assignee pickers to the server fields', () => {
        const conditions = territoryConditionsFromUrl(
            territoryConditionsToUrl([
                { columnKey: 'department', operator: 'in', value: ['dep-1'] },
                { columnKey: 'assignee', operator: 'in', value: ['admin-1'] },
            ] as never),
            columns,
        );
        const filter = toTerritoryOptions({ ...BLANK_TERRITORIES_FILTERS, conditions }, columns)
            .filter as Record<string, unknown>;
        expect(filter).toEqual({
            departmentErpId: { in: ['dep-1'] },
            assigneeId: { in: ['admin-1'] },
        });
    });

    it('sorts only by fields the server accepts', () => {
        const sortable = buildTerritoryColumns()
            .map(c => c.sortField)
            .filter(Boolean);
        for (const field of sortable) expect(TERRITORY_SORT_FIELDS).toContain(field);
    });
});

describe('territory rules', () => {
    it('shows the stored inactive status as closed', () => {
        expect(territoryStatusKey('active')).toBe('active');
        expect(territoryStatusKey('inactive')).toBe('closed');
    });

    it('validates codes and calendar days like the server', () => {
        expect(CODE_PATTERN.test('b2b-north')).toBe(true);
        expect(CODE_PATTERN.test('-x')).toBe(false);
        expect(CODE_PATTERN.test('Upper')).toBe(false);
        expect(isIsoDay('2026-12-01')).toBe(true);
        expect(isIsoDay('01.12.2026')).toBe(false);
    });
});
