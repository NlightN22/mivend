import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterToVendure';
import { describeCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterDescribe';
import {
    NOT_SPECIFIED_VALUE,
    type FilterColumn,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';

import { buildDiscountsColumns } from '../../components/discounts/discountsColumns';
import { ERP_DOCUMENT_COLUMNS } from '../../components/erp-documents/erpDocumentsColumns';
import { POWER_OF_ATTORNEY_COLUMNS } from '../../components/erp-documents/powersOfAttorneyColumns';
import {
    inboxDefinition,
    outboxDefinition,
} from '../../components/exchange-health/exchangeColumns';
import { ALL_COLUMNS as ORDER_COLUMNS } from '../../components/orders/ordersColumns';
import { buildPaymentsColumns } from '../../components/payments/paymentsColumns';
import { buildProformaInvoicesColumns } from '../../components/proforma-invoices/proformaInvoicesColumns';
import { SETTLEMENTS_COLUMNS } from '../../components/settlements/settlementsColumns';

function column(columns: FilterColumn[], key: string): FilterColumn {
    const found = columns.find(c => c.key === key);
    if (!found) throw new Error(`no column ${key}`);
    return found;
}

describe('entity columns use the multi-value picker', () => {
    const cases: Array<[string, FilterColumn[], string]> = [
        ['proforma customer', toFilterColumns(buildProformaInvoicesColumns()), 'customer'],
        ['payment customer', toFilterColumns(buildPaymentsColumns()), 'customer'],
        ['discount customer', toFilterColumns(buildDiscountsColumns()), 'customer'],
        ['erp document customer', toFilterColumns(ERP_DOCUMENT_COLUMNS), 'customer'],
        ['erp document contract', toFilterColumns(ERP_DOCUMENT_COLUMNS), 'contract'],
        ['erp document organization', toFilterColumns(ERP_DOCUMENT_COLUMNS), 'organization'],
        ['power of attorney holder', toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'holder'],
        ['power of attorney customer', toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'customer'],
        ['power of attorney contract', toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'contract'],
        ['settlement contract', toFilterColumns(SETTLEMENTS_COLUMNS), 'contract'],
        ['inbox stream', toFilterColumns(inboxDefinition().columns), 'stream'],
        ['outbox event type', toFilterColumns(outboxDefinition().columns), 'eventType'],
    ];

    it.each(cases)(
        '%s is a reference column with a lookup and is one of / is not one of',
        (_n, cols, key) => {
            const c = column(cols, key);
            expect(c.type).toBe('reference');
            expect(typeof c.suggest).toBe('function');
            expect(c.operators).toEqual(expect.arrayContaining(['in', 'notIn']));
            expect(c.operators).not.toContain('eq');
        },
    );

    it('nullable fields offer Not specified and map it to the empty member', () => {
        for (const [cols, key] of [
            [toFilterColumns(ERP_DOCUMENT_COLUMNS), 'contract'],
            [toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'holder'],
            [toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'contract'],
            [toFilterColumns(SETTLEMENTS_COLUMNS), 'contract'],
        ] as const) {
            expect(column([...cols], key).nullable).toBe(true);
        }
        const cols = toFilterColumns(ERP_DOCUMENT_COLUMNS);
        expect(
            toVendureFilter(
                [{ columnKey: 'contract', operator: 'in', value: [NOT_SPECIFIED_VALUE, 'k'] }],
                cols,
            ),
        ).toEqual({ contract: { in: ['', 'k'] } });
    });

    it('the power of attorney status is a select that takes lists', () => {
        const status = column(toFilterColumns(POWER_OF_ATTORNEY_COLUMNS), 'status');
        expect(status.type).toBe('select');
        expect(status.operators).toBeUndefined();
    });
});

describe('labels of the null member', () => {
    const labels = (key: string, fallback: string): string =>
        ({ nullablePlacedByCustomer: 'Customer', nullableAllCustomers: 'All customers' })[key] ??
        fallback;

    it('placed by names the customer instead of Not specified', () => {
        const placedBy = column(toFilterColumns(ORDER_COLUMNS), 'placedBy');
        expect(placedBy.nullableLabelKey).toBe('nullablePlacedByCustomer');
        expect(
            describeCondition(
                { columnKey: 'placedBy', operator: 'in', value: [NOT_SPECIFIED_VALUE, '7'] },
                placedBy,
                labels,
            ),
        ).toContain('Customer');
    });

    it('a discount without customers reads as all customers, other columns keep Not specified', () => {
        const customer = column(toFilterColumns(buildDiscountsColumns()), 'customer');
        expect(customer.nullableLabelKey).toBe('nullableAllCustomers');
        const manager = column(toFilterColumns(ORDER_COLUMNS), 'manager');
        expect(manager.nullableLabelKey).toBeUndefined();
        expect(
            describeCondition(
                { columnKey: 'manager', operator: 'in', value: [NOT_SPECIFIED_VALUE] },
                manager,
                labels,
            ),
        ).toContain('Not specified');
    });
});
