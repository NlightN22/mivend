import { describe, expect, it } from 'vitest';
import {
    conditionsFromQuery,
    conditionsToQuery,
    groupToken,
    sanitizeConditions,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { conditionsToPaymentsFilter, PAYMENTS_FILTER_COLUMNS } from '../../api/paymentsFilter';
import {
    conditionsToProformaInvoicesFilter,
    PROFORMA_INVOICES_FILTER_COLUMNS,
} from '../../api/proformaInvoicesFilter';
import {
    conditionsToSettlementsFilter,
    SETTLEMENTS_FILTER_COLUMNS,
} from '../../api/settlementsFilter';
import {
    conditionsToErpDocumentFilter,
    ERP_DOCUMENT_FILTER_COLUMNS,
} from '../../api/erpDocumentsFilter';
import { POWER_OF_ATTORNEY_FILTER_COLUMNS } from '../../api/powersOfAttorneyList';
import { conditionsToDiscountsFilter, DISCOUNTS_FILTER_COLUMNS } from '../../api/discountsFilter';
import {
    conditionsToErpDiscountsFilter,
    ERP_DISCOUNTS_FILTER_COLUMNS,
} from '../../api/erpDiscountsFilter';
import { conditionsToOrdersFilter, ORDERS_FILTER_COLUMNS } from '../../api/orders-filter';

const inGroup: FilterCondition = {
    columnKey: 'customer',
    operator: 'inGroup',
    value: [groupToken('Retail: south', 'Retail: south'), groupToken('Wholesale', 'Wholesale')],
};
const notInGroup: FilterCondition = {
    columnKey: 'customer',
    operator: 'notInGroup',
    value: [groupToken('Dealers', 'Dealers')],
};

type Adapter = (conditions: FilterCondition[]) => unknown;

const ADAPTERS: [string, FilterColumn[], Adapter][] = [
    ['payments', PAYMENTS_FILTER_COLUMNS, conditionsToPaymentsFilter],
    ['proforma invoices', PROFORMA_INVOICES_FILTER_COLUMNS, conditionsToProformaInvoicesFilter],
    ['settlements', SETTLEMENTS_FILTER_COLUMNS, conditionsToSettlementsFilter],
    ['ERP documents', ERP_DOCUMENT_FILTER_COLUMNS, conditionsToErpDocumentFilter],
    [
        'powers of attorney',
        POWER_OF_ATTORNEY_FILTER_COLUMNS,
        c => toVendureFilter(c, POWER_OF_ATTORNEY_FILTER_COLUMNS),
    ],
    ['discount registry', DISCOUNTS_FILTER_COLUMNS, conditionsToDiscountsFilter],
    ['orders', ORDERS_FILTER_COLUMNS, conditionsToOrdersFilter],
    ['ERP discounts', ERP_DISCOUNTS_FILTER_COLUMNS, conditionsToErpDiscountsFilter],
];

describe.each(ADAPTERS)('customer groups in the %s list', (_name, columns, adapter) => {
    it('sends the group ids to inGroup and notInGroup of the customer field', () => {
        expect(adapter([inGroup])).toEqual({
            customer: { inGroup: ['Retail: south', 'Wholesale'] },
        });
        expect(adapter([notInGroup])).toEqual({ customer: { notInGroup: ['Dealers'] } });
    });

    it('keeps a group condition next to a customer pick, the second one under _and', () => {
        const pick: FilterCondition = { columnKey: 'customer', operator: 'in', value: ['Acme'] };
        expect(adapter([pick, inGroup])).toEqual({
            customer: { in: ['Acme'] },
            _and: [{ customer: { inGroup: ['Retail: south', 'Wholesale'] } }],
        });
    });

    it('round-trips through the URL and a saved view', () => {
        const both = [inGroup, notInGroup];
        expect(conditionsFromQuery(conditionsToQuery(both), columns)).toEqual(both);
        expect(sanitizeConditions(both, columns)).toEqual(both);
    });
});
