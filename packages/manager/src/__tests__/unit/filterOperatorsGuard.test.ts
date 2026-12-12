// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { operatorsFor } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterOperators';
import {
    conditionsToQuery,
    sanitizeConditions,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterQuery';
import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    toFilterColumns,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildCustomersColumns } from '../../components/customers/customersColumns';

const modules = import.meta.glob<Record<string, unknown>>(
    [
        '../../components/**/*.ts',
        '!../../components/**/*.stories.ts',
        '!../../components/**/*.test.ts',
    ],
    { eager: true },
);

const isColumns = (value: unknown): value is AdvancedDataTableColumn[] =>
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(c => typeof c === 'object' && c !== null && 'field' in c);

function collectColumns(): { source: string; columns: AdvancedDataTableColumn[] }[] {
    const found: { source: string; columns: AdvancedDataTableColumn[] }[] = [];
    for (const [path, mod] of Object.entries(modules)) {
        for (const [name, value] of Object.entries(mod)) {
            let candidate: unknown = value;
            if (typeof value === 'function' && value.length === 0 && /columns/i.test(name)) {
                try {
                    candidate = value();
                } catch {
                    continue;
                }
            }
            if (isColumns(candidate)) found.push({ source: `${path}#${name}`, columns: candidate });
        }
    }
    return found;
}

describe('declared filter operators', () => {
    const lists = collectColumns();

    it('finds the column declarations of the manager lists', () => {
        expect(lists.length).toBeGreaterThan(10);
    });

    it('leaves every declared filter column at least one usable operator', () => {
        const empty: string[] = [];
        for (const { source, columns } of lists) {
            for (const column of toFilterColumns(columns)) {
                if (column.operators && operatorsFor(column).length === 0) {
                    empty.push(`${source} ${column.key}`);
                }
            }
        }
        expect(empty).toEqual([]);
    });
});

describe('counterparty boolean filters', () => {
    const columns = toFilterColumns(buildCustomersColumns({ managerFilter: true }));

    it.each([
        ['partner', 'hasPartner'],
        ['contractScan', 'hasUnscannedActiveContract'],
    ])('%s offers isTrue and isFalse', key => {
        const column = columns.find(c => c.key === key);
        expect(column && operatorsFor(column)).toEqual(['isTrue', 'isFalse']);
        expect(column?.serverField).toBe(
            key === 'partner' ? 'hasPartner' : 'hasUnscannedActiveContract',
        );
    });

    it('keeps a partner:isTrue URL condition and maps it to hasPartner eq true', () => {
        const kept = sanitizeConditions(
            [{ columnKey: 'partner', operator: 'isTrue', value: '' }],
            columns,
        );
        expect(kept).toHaveLength(1);
        expect(conditionsToQuery(kept)).toContain('partner');
        expect(toVendureFilter(kept, columns)).toEqual({ hasPartner: { eq: true } });
        const no = sanitizeConditions(
            [{ columnKey: 'partner', operator: 'isFalse', value: '' }],
            columns,
        );
        expect(toVendureFilter(no, columns)).toEqual({ hasPartner: { eq: false } });
    });
});
