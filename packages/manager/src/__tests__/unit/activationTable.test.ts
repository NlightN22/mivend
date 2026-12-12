import { describe, expect, it } from 'vitest';
import { groupToken } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { NOT_SPECIFIED_VALUE } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';
import { operatorsFor } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterOperators';
import {
    ACTIVATION_VIEWS,
    activationConditionsFromUrl,
    activationConditionsToUrl,
    conditionsToCounterpartyFilter,
    readinessOfView,
} from '../../api/activationFilter';
import {
    buildActivationColumns,
    DEFAULT_HIDDEN_COLUMNS,
} from '../../components/bulk-operations/activationColumns';
import {
    READINESS_BADGE_VARIANT,
    readinessBlocker,
    readinessOf,
    readinessText,
} from '../../components/bulk-operations/activationReadiness';

describe('activation table columns', () => {
    const columns = buildActivationColumns();

    it('uses the filter builder only: no header funnels', () => {
        expect(columns.every(c => c.filterConfig.type === 'none')).toBe(true);
    });

    it('has one required identifying column with the mobile title, and one mobile badge', () => {
        expect(columns.filter(c => c.required).map(c => c.field)).toEqual(['shortName']);
        expect(columns.filter(c => c.mobile?.primary).map(c => c.field)).toEqual(['shortName']);
        expect(columns.filter(c => c.mobile?.badge).map(c => c.field)).toEqual(['readiness']);
    });

    it('branch filter is the registry branch picker and offers Not specified', () => {
        const branch = columns.find(c => c.field === 'branch');
        expect(branch).toMatchObject({ filterType: 'select', filterField: 'branchId' });
        expect(branch?.filterNullable).toBe(true);
    });

    it('offers no operator the server rejects (regex-based starts/ends with)', () => {
        for (const column of toFilterColumns(columns)) {
            const operators = operatorsFor(column);
            expect(operators).not.toContain('startsWith');
            expect(operators).not.toContain('endsWith');
        }
    });

    it('hides the secondary columns by default', () => {
        expect(DEFAULT_HIDDEN_COLUMNS).toEqual(['phone', 'isActive']);
    });
});

describe('activation views', () => {
    it('are All plus the six readiness states, and only the states reach the server', () => {
        expect(ACTIVATION_VIEWS.map(v => v.key)).toEqual([
            'all',
            'ready',
            'missing-data',
            'no-partner',
            'inn-duplicate',
            'erp-inactive',
            'activated',
        ]);
        expect(readinessOfView('all')).toBeUndefined();
        expect(readinessOfView('missing-data')).toBe('missing-data');
        expect(readinessOfView('bogus')).toBeUndefined();
    });
});

describe('conditionsToCounterpartyFilter', () => {
    it('maps builder conditions to the server field names', () => {
        expect(
            conditionsToCounterpartyFilter([
                { columnKey: 'manager', operator: 'in', value: ['pat'] },
                { columnKey: 'branch', operator: 'in', value: ['b1'] },
                { columnKey: 'isActive', operator: 'isFalse', value: '' },
                { columnKey: 'officialEmail', operator: 'isNull', value: '' },
            ]),
        ).toEqual({
            managerErpId: { in: ['pat'] },
            branchId: { in: ['b1'] },
            isActive: { eq: false },
            officialEmail: { isNull: true },
        });
    });

    it('sends Not specified as the empty member next to picked branches', () => {
        expect(
            conditionsToCounterpartyFilter([
                { columnKey: 'branch', operator: 'in', value: [NOT_SPECIFIED_VALUE, 'b1'] },
                { columnKey: 'manager', operator: 'notIn', value: [NOT_SPECIFIED_VALUE] },
            ]),
        ).toEqual({ branchId: { in: ['', 'b1'] }, managerErpId: { notIn: [''] } });
    });

    it('puts a second condition on the same field into _and and ignores unknown columns', () => {
        const filter = conditionsToCounterpartyFilter([
            { columnKey: 'inn', operator: 'contains', value: '77' },
            { columnKey: 'inn', operator: 'notContains', value: '88' },
            { columnKey: 'nope', operator: 'eq', value: 'x' },
        ]);
        expect(filter).toEqual({
            inn: { contains: '77' },
            _and: [{ inn: { notContains: '88' } }],
        });
    });

    it('round-trips through the URL', () => {
        const conditions = [{ columnKey: 'branch', operator: 'in' as const, value: ['b1', 'b2'] }];
        expect(activationConditionsFromUrl(activationConditionsToUrl(conditions))).toEqual(
            conditions,
        );
    });
});

describe('readinessOf', () => {
    it('reads the server value and falls back to missing data for an unknown one', () => {
        expect(readinessOf({ portalReadiness: 'inn-duplicate' })).toBe('inn-duplicate');
        expect(readinessOf({ portalReadiness: 'ready' })).toBe('ready');
        expect(readinessOf({ portalReadiness: 'future-state' })).toBe('missing-data');
    });
});

describe('readinessText', () => {
    const full = { phone: '1', officialEmail: 'a@example.test', inn: '7700000001' };

    it('names exactly what is missing', () => {
        expect(readinessText('missing-data', { ...full, phone: null })).toBe('Missing phone (ERP)');
        expect(readinessText('missing-data', { ...full, officialEmail: '' })).toBe(
            'Missing email (ERP)',
        );
        expect(readinessText('missing-data', { ...full, inn: null })).toBe('Missing INN (ERP)');
        expect(readinessText('missing-data', { ...full, inn: ' - ' })).toBe('Missing INN (ERP)');
        expect(readinessText('missing-data', { phone: '', officialEmail: null, inn: '' })).toBe(
            'Missing phone, email and INN (ERP)',
        );
        expect(readinessText('missing-data', { ...full, phone: null, inn: null })).toBe(
            'Missing phone and INN (ERP)',
        );
    });

    it('explains a blocker and says nothing for a record that can be activated', () => {
        expect(readinessBlocker('erp-inactive')).toBe(
            'Cannot be activated: the counterparty is inactive in the ERP',
        );
        expect(readinessBlocker('inn-duplicate')).toContain('already has a portal login');
        expect(readinessBlocker('no-partner')).toContain('no current partner');
        expect(readinessBlocker('ready')).toBe('');
        expect(readinessBlocker('activated')).toBe('');
    });

    it('uses the plain label for the other states', () => {
        expect(readinessText('ready', full)).toBe('Ready to activate');
        expect(readinessText('inn-duplicate', full)).toBe('Duplicate INN');
        expect(readinessText('no-partner', full)).toBe('No partner');
        expect(readinessOf({ portalReadiness: 'no-partner' })).toBe('no-partner');
        expect(READINESS_BADGE_VARIANT['no-partner']).toBe('warning');
        expect(readinessText('erp-inactive', { phone: null, officialEmail: null, inn: null })).toBe(
            'Inactive in ERP',
        );
    });
});

describe('activation group filter', () => {
    it('offers the group operators on the customer name column', () => {
        const name = buildActivationColumns().find(c => c.field === 'shortName');
        expect(name?.filterOperators).toEqual(['in', 'notIn', 'inGroup', 'notInGroup']);
        expect(name?.filterGroupSuggest).toBeTypeOf('function');
    });

    it('sends the chosen groups to the server filter, which matches each subtree', () => {
        const filter = conditionsToCounterpartyFilter([
            {
                columnKey: 'shortName',
                operator: 'inGroup',
                value: [groupToken('Dealers', 'Dealers')],
            },
        ]);
        expect(filter).toEqual({ shortName: { inGroup: ['Dealers'] } });
    });
});
