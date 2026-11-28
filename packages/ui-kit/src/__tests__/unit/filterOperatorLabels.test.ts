import { describe, expect, it } from 'vitest';
import { describeCondition } from '../../components/MvFilterBuilder/filterDescribe';
import { operatorLabel, operatorsFor } from '../../components/MvFilterBuilder/filterOperators';
import {
    NOT_SPECIFIED_VALUE,
    type FilterColumn,
} from '../../components/MvFilterBuilder/filterBuilderTypes';

const ru = (key: string, fallback: string): string =>
    ({ operator_contains: 'содержит', operatorSelect_eq: 'это' })[key] ?? fallback;
const text: FilterColumn = { key: 'name', label: 'Название', type: 'string' };
const select: FilterColumn = { key: 'state', label: 'Статус', type: 'select', options: [] };

describe('filter operator labels', () => {
    it('keeps the English text without a translation provider', () => {
        expect(operatorLabel(text, 'contains')).toBe('contains');
        expect(operatorLabel(select, 'eq')).toBe('is');
    });

    it('takes the app translation for text and select operators', () => {
        expect(operatorLabel(text, 'contains', ru)).toBe('содержит');
        expect(operatorLabel(select, 'eq', ru)).toBe('это');
    });

    it('reads in and notIn as one of for select and reference columns', () => {
        const reference: FilterColumn = { key: 'c', label: 'C', type: 'reference' };
        expect(operatorLabel(select, 'in')).toBe('is one of');
        expect(operatorLabel(select, 'notIn')).toBe('is not one of');
        expect(operatorLabel(reference, 'in')).toBe('is one of');
        expect(operatorLabel(reference, 'notIn')).toBe('is not one of');
    });

    it('offers eq and notEq only to string, number and id columns by default', () => {
        expect(operatorsFor(select)).toEqual(['in', 'notIn']);
        expect(operatorsFor({ ...select, type: 'reference' })).not.toContain('eq');
        expect(operatorsFor({ ...select, type: 'string' })).toContain('eq');
    });

    it('shows the not-specified value as text in a chip and keeps counts out', () => {
        const column: FilterColumn = {
            ...select,
            options: [{ value: 'a', label: 'Alpha', hint: '12' }],
        };
        const chip = describeCondition(
            { columnKey: 'state', operator: 'in', value: ['a', NOT_SPECIFIED_VALUE] },
            column,
        );
        expect(chip).toBe('Статус is one of Alpha, Not specified');
    });

    it('falls back per operator when the app has no entry', () => {
        expect(operatorLabel(text, 'startsWith', ru)).toBe('starts with');
    });

    it('translates the operator inside a chip', () => {
        const chip = describeCondition(
            { columnKey: 'name', operator: 'contains', value: 'болт' },
            text,
            ru,
        );
        expect(chip).toBe('Название содержит болт');
    });
});
