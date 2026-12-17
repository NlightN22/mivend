import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ListQueryConfig } from 'shared';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../../../..');
const PLUGINS = join(ROOT, 'packages/plugins');
// The committed Admin API snapshot, so it includes the fields Vendure adds itself.
const SCHEMA = readFileSync(join(ROOT, 'packages/manager/schema/admin-api.graphql'), 'utf8');

function inputFields(type: string): string[] {
    const body = new RegExp(`^input ${type} \\{\\n([\\s\\S]*?)^\\}`, 'm').exec(SCHEMA);
    if (!body) throw new Error(`No input ${type} in the schema snapshot`);
    return [...body[1].matchAll(/^ {2}(\w+):/gm)].map(m => m[1]).filter(f => !f.startsWith('_'));
}

type Module = Record<string, unknown>;
const constant = (m: Module): ListQueryConfig[] => [m.CONFIG as ListQueryConfig];
const built =
    (name: string, ...args: unknown[]) =>
    (m: Module): ListQueryConfig[] =>
        args.map(arg => (m[name] as (a: unknown) => ListQueryConfig)(arg));

interface List {
    file: string;
    configs: (m: Module) => ListQueryConfig[];
    sort?: string;
    filter: string;
}

const LISTS: List[] = [
    {
        file: 'acquiring/src/payment-list-query',
        configs: constant,
        sort: 'PaymentSortParameter',
        filter: 'PaymentFilterParameter',
    },
    {
        file: 'acquiring/src/proforma-invoice-list-query',
        configs: constant,
        sort: 'ProformaInvoiceSortParameter',
        filter: 'ProformaInvoiceFilterParameter',
    },
    {
        file: 'counterparty/src/counterparty-list-query',
        configs: constant,
        filter: 'CounterpartyFilterParameter',
    },
    {
        file: 'counterparty/src/power-of-attorney-list/power-of-attorney-list-query',
        configs: constant,
        sort: 'PowerOfAttorneySort',
        filter: 'PowerOfAttorneyFilter',
    },
    {
        file: 'erp-order/src/erp-document-list/erp-document-list-query',
        configs: built('configFor', 'customerClaim', 'salesCorrection', 'orderCorrection'),
        sort: 'ErpDocumentSort',
        filter: 'ErpDocumentFilter',
    },
    {
        file: 'erp-order/src/order-list-query',
        configs: constant,
        sort: 'OrderListSort',
        filter: 'OrderListFilter',
    },
    {
        file: 'external-approvals/src/list/external-approval-list-query',
        configs: constant,
        sort: 'ExternalApprovalSortParameter',
        filter: 'ExternalApprovalFilterParameter',
    },
    {
        file: 'price-entry/src/discount-registry-list-query',
        configs: constant,
        sort: 'DiscountRegistrySortParameter',
        filter: 'DiscountRegistryFilterParameter',
    },
    {
        file: 'price-entry/src/discount-setup-list.query',
        configs: built('filterConfig', null),
        filter: 'DiscountSetupFilterParameter',
    },
    {
        file: 'sales-planning/src/sales-plan-list-query',
        configs: built('configFor', 'x'),
        sort: 'SalesPlanSortParameter',
        filter: 'SalesPlanFilterParameter',
    },
    {
        file: 'rebate/src/rebate-register-query',
        configs: m => [m.AGREEMENT_CONFIG as ListQueryConfig],
        sort: 'RebateAgreementSortParameter',
        filter: 'RebateAgreementFilterParameter',
    },
    {
        file: 'rebate/src/rebate-register-query',
        configs: m => [m.SETTLEMENT_CONFIG as ListQueryConfig],
        sort: 'RebateSettlementSortParameter',
        filter: 'RebateSettlementFilterParameter',
    },
    {
        file: 'settlement/src/settlement-list-query',
        configs: constant,
        sort: 'SettlementSortParameter',
        filter: 'SettlementFilterParameter',
    },
    {
        file: 'territories/src/product/control-uncovered-list-query',
        configs: constant,
        sort: 'ProductUncoveredSortParameter',
        filter: 'ProductUncoveredFilterParameter',
    },
    {
        file: 'territories/src/product/violation-query',
        configs: constant,
        sort: 'TerritoryProductViolationSortParameter',
        filter: 'TerritoryProductViolationFilterParameter',
    },
    {
        file: 'territories/src/territory-list-query',
        configs: built('configFor', '2026-01-01'),
        sort: 'TerritorySortParameter',
        filter: 'TerritoryFilterParameter',
    },
    {
        file: 'territories/src/unassigned-query',
        configs: (m: Module): ListQueryConfig[] => [
            (m.configFor as (day: string, channelId: number) => ListQueryConfig)('2026-01-01', 1),
        ],
        sort: 'UnassignedPartnerSortParameter',
        filter: 'UnassignedPartnerFilterParameter',
    },
];

describe('lists on the shared filter engine match the GraphQL schema', () => {
    it.each(LISTS)('$file', async list => {
        const configs = list.configs((await import(join(PLUGINS, `${list.file}.ts`))) as Module);
        const fields = new Set(configs.flatMap(c => Object.keys(c.fields)));
        const schemaFilter = inputFields(list.filter);
        expect(
            [...fields].filter(f => !schemaFilter.includes(f)),
            'filterable but not in the schema',
        ).toEqual([]);
        if (!list.sort) return;
        const sortable = new Set(configs.flatMap(c => c.sortable));
        const schemaSort = inputFields(list.sort);
        expect(
            [...sortable].filter(f => !schemaSort.includes(f)),
            'sortable but not in the schema',
        ).toEqual([]);
        expect(
            schemaSort.filter(f => !sortable.has(f)),
            'offered by the schema but not sortable',
        ).toEqual([]);
    });
});
