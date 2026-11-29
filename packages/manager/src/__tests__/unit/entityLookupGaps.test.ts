import { describe, expect, it } from 'vitest';
import {
    conditionsFromQuery,
    conditionsToQuery,
    describeCondition,
    groupToken,
    sanitizeConditions,
    NOT_SPECIFIED_VALUE,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { conditionsToPaymentsFilter, PAYMENTS_FILTER_COLUMNS } from '../../api/paymentsFilter';
import {
    conditionsToProformaInvoicesFilter,
    PROFORMA_INVOICES_FILTER_COLUMNS,
} from '../../api/proformaInvoicesFilter';
import {
    conditionsToErpDocumentFilter,
    ERP_DOCUMENT_FILTER_COLUMNS,
} from '../../api/erpDocumentsFilter';
import { conditionsToOrdersFilter, ORDERS_FILTER_COLUMNS } from '../../api/orders-filter';
import { conditionsToSalesPlansFilter } from '../../api/salesPlansFilter';
import {
    conditionsToErpDiscountsFilter,
    ERP_DISCOUNTS_FILTER_COLUMNS,
} from '../../api/erpDiscountsFilter';
import { conditionsToCustomersFilter, CUSTOMERS_FILTER_COLUMNS } from '../../api/customersFilter';
import { restoreErpDiscountsFilters } from '../../api/erpDiscountsList';

const picked: FilterCondition = {
    columnKey: 'tradingPoint',
    operator: 'in',
    value: [groupToken('7', 'Central: store'), groupToken('9', 'Harbor')],
};

const LISTS: [string, FilterColumn[], (c: FilterCondition[]) => unknown][] = [
    ['payments', PAYMENTS_FILTER_COLUMNS, conditionsToPaymentsFilter],
    ['proforma invoices', PROFORMA_INVOICES_FILTER_COLUMNS, conditionsToProformaInvoicesFilter],
    ['ERP documents', ERP_DOCUMENT_FILTER_COLUMNS, conditionsToErpDocumentFilter],
    ['orders', ORDERS_FILTER_COLUMNS, conditionsToOrdersFilter],
];

describe.each(LISTS)('trading point filter in the %s list', (_name, columns, adapter) => {
    it('sends the ids, the name is only shown', () => {
        expect(adapter([picked])).toEqual({ tradingPointId: { in: ['7', '9'] } });
        expect(adapter([{ ...picked, operator: 'notIn' }])).toEqual({
            tradingPointId: { notIn: ['7', '9'] },
        });
    });

    it('maps Not specified to the empty member next to a pick', () => {
        const value = [groupToken('7', 'Central: store'), NOT_SPECIFIED_VALUE];
        expect(adapter([{ ...picked, value }])).toEqual({ tradingPointId: { in: ['7', ''] } });
    });

    it('shows the name in the chip and round-trips through the URL', () => {
        const column = columns.find(c => c.key === 'tradingPoint')!;
        expect(describeCondition(picked, column)).toContain('Central: store, Harbor');
        expect(conditionsFromQuery(conditionsToQuery([picked]), columns)).toEqual([picked]);
        expect(sanitizeConditions([picked], columns)).toEqual([picked]);
    });
});

describe('sales plans department manager', () => {
    it('filters the owner column by the administrator id', () => {
        const pick: FilterCondition = { columnKey: 'owner', operator: 'notIn', value: ['5'] };
        expect(conditionsToSalesPlansFilter([pick])).toEqual({
            departmentManagerId: { notIn: ['5'] },
        });
    });
});

describe('customers list customer column', () => {
    it('takes group operators and still restores a stored plain pick', () => {
        const group: FilterCondition = {
            columnKey: 'shortName',
            operator: 'inGroup',
            value: [groupToken('Dealers', 'Dealers')],
        };
        expect(conditionsToCustomersFilter([group])).toEqual({
            shortName: { inGroup: ['Dealers'] },
        });
        const old: FilterCondition = { columnKey: 'shortName', operator: 'in', value: ['Acme'] };
        expect(sanitizeConditions([old], CUSTOMERS_FILTER_COLUMNS)).toEqual([old]);
    });
});

describe('ERP discounts builder', () => {
    it('builds the customer and status conditions', () => {
        const conditions: FilterCondition[] = [
            { columnKey: 'customer', operator: 'notIn', value: ['Acme'] },
            { columnKey: 'status', operator: 'in', value: ['running', 'upcoming'] },
        ];
        expect(conditionsToErpDiscountsFilter(conditions)).toEqual({
            customer: { notIn: ['Acme'] },
            status: { in: ['running', 'upcoming'] },
        });
    });

    it('drops stored conditions of unknown columns and keeps the known ones', () => {
        const stored = {
            search: 'a',
            view: 'running',
            conditions: [
                { columnKey: 'customer', operator: 'in', value: ['Acme'] },
                { columnKey: 'gone', operator: 'eq', value: 'x' },
            ],
        };
        expect(restoreErpDiscountsFilters(stored).conditions).toEqual([stored.conditions[0]]);
        expect(restoreErpDiscountsFilters({ search: 'a' }).conditions).toEqual([]);
        expect(ERP_DISCOUNTS_FILTER_COLUMNS.map(c => c.key)).toContain('customer');
    });
});
