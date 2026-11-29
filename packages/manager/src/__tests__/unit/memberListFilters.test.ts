import { describe, expect, it } from 'vitest';
import {
    conditionsFromQuery,
    conditionsToQuery,
    NOT_SPECIFIED_VALUE,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { memberLists } from '../../api/memberLists';
import { conditionsToPortalUserLists, USERS_FILTER_COLUMNS } from '../../api/usersFilter';
import { conditionsToGrantLists, GRANTS_FILTER_COLUMNS } from '../../api/visibilityGrantsFilter';
import { documentExtraFilterColumns, NO_EXTRA_OPTIONS } from '../../api/documentFilterExtras';
import { PAYMENTS_FILTER_COLUMNS, conditionsToPaymentsFilter } from '../../api/paymentsFilter';
import {
    PROFORMA_INVOICES_FILTER_COLUMNS,
    conditionsToProformaInvoicesFilter,
} from '../../api/proformaInvoicesFilter';
import {
    ERP_DOCUMENT_FILTER_COLUMNS,
    conditionsToErpDocumentFilter,
} from '../../api/erpDocumentsFilter';
import { conditionsToOrdersFilter } from '../../api/orders-filter';
import {
    conditionsToSalesPlansFilter,
    SALES_PLANS_FILTER_COLUMNS,
} from '../../api/salesPlansFilter';

const cond = (columnKey: string, operator: 'in' | 'notIn', value: string[]): FilterCondition => ({
    columnKey,
    operator,
    value,
});

describe('memberLists', () => {
    it('intersects "is one of", unions "is not one of" and maps Not specified to the empty string', () => {
        const lists = memberLists(
            [
                cond('department', 'in', ['a', 'b', NOT_SPECIFIED_VALUE]),
                cond('department', 'in', ['b', NOT_SPECIFIED_VALUE]),
                cond('department', 'notIn', ['x']),
                cond('department', 'notIn', ['y']),
                cond('branch', 'in', ['other']),
            ],
            'department',
        );
        expect(lists).toEqual({ in: ['b', ''], notIn: ['x', 'y'] });
    });

    it('is empty without a condition on the column', () => {
        expect(memberLists([], 'department')).toEqual({ in: [], notIn: [] });
    });
});

describe('portal users list arguments', () => {
    it('maps status, department and branch to the include and exclude lists', () => {
        expect(
            conditionsToPortalUserLists([
                cond('status', 'in', ['active']),
                cond('department', 'in', ['d1']),
                cond('department', 'notIn', [NOT_SPECIFIED_VALUE]),
                cond('branch', 'notIn', ['b1']),
            ]),
        ).toEqual({
            statuses: ['active'],
            excludeStatuses: undefined,
            departmentIds: ['d1'],
            excludeDepartmentIds: [''],
            branchIds: undefined,
            excludeBranchIds: ['b1'],
        });
    });

    it('round-trips the conditions through the URL', () => {
        const picked = [cond('department', 'in', ['d1']), cond('branch', 'notIn', ['b1'])];
        expect(conditionsFromQuery(conditionsToQuery(picked), USERS_FILTER_COLUMNS)).toEqual(
            picked,
        );
    });
});

describe('visibility grants list arguments', () => {
    it('maps grantee and manager to their id lists', () => {
        expect(
            conditionsToGrantLists([
                cond('granteeName', 'in', ['7']),
                cond('managerName', 'notIn', ['9']),
                cond('status', 'notIn', ['revoked']),
            ]),
        ).toEqual({
            statuses: undefined,
            excludeStatuses: ['revoked'],
            granteeIds: ['7'],
            excludeGranteeIds: undefined,
            managerIds: undefined,
            excludeManagerIds: ['9'],
        });
    });

    it('round-trips the conditions through the URL', () => {
        const picked = [cond('granteeName', 'notIn', ['7']), cond('managerName', 'in', ['9'])];
        expect(conditionsFromQuery(conditionsToQuery(picked), GRANTS_FILTER_COLUMNS)).toEqual(
            picked,
        );
    });
});

describe('document lists organization and branch columns', () => {
    it('offers organization only where the list has no column of its own', () => {
        expect(documentExtraFilterColumns(NO_EXTRA_OPTIONS, true).map(c => c.key)).toEqual([
            'organization',
            'tradingPoint',
            'branch',
        ]);
        expect(documentExtraFilterColumns(NO_EXTRA_OPTIONS, false).map(c => c.key)).toEqual([
            'tradingPoint',
            'branch',
        ]);
    });

    it.each([
        ['payments', PAYMENTS_FILTER_COLUMNS, conditionsToPaymentsFilter],
        ['proforma invoices', PROFORMA_INVOICES_FILTER_COLUMNS, conditionsToProformaInvoicesFilter],
    ])('maps organization and branch of %s to the server id fields', (_n, columns, adapter) => {
        const picked = [cond('organization', 'in', ['3']), cond('branch', 'notIn', ['5'])];
        expect(adapter(picked)).toEqual({
            organizationId: { in: ['3'] },
            branchId: { notIn: ['5'] },
        });
        expect(conditionsFromQuery(conditionsToQuery(picked), columns)).toEqual(picked);
    });

    it('maps the branch of ERP documents and round-trips it', () => {
        const picked = [cond('branch', 'in', ['5', NOT_SPECIFIED_VALUE])];
        expect(conditionsToErpDocumentFilter(picked)).toEqual({ branchId: { in: ['5', ''] } });
        expect(conditionsFromQuery(conditionsToQuery(picked), ERP_DOCUMENT_FILTER_COLUMNS)).toEqual(
            picked,
        );
    });
});

describe('orders and sales plans entity columns', () => {
    it('maps the order branch and customer picks', () => {
        expect(
            conditionsToOrdersFilter([
                cond('branch', 'in', ['5']),
                cond('customer', 'notIn', ['Acme']),
            ]),
        ).toEqual({ branchId: { in: ['5'] }, customer: { notIn: ['Acme'] } });
    });

    it('maps the sales plan department to the ERP id field and round-trips it', () => {
        const picked = [cond('department', 'in', ['d1'])];
        expect(conditionsToSalesPlansFilter(picked)).toEqual({ departmentErpId: { in: ['d1'] } });
        expect(conditionsFromQuery(conditionsToQuery(picked), SALES_PLANS_FILTER_COLUMNS)).toEqual(
            picked,
        );
    });
});
