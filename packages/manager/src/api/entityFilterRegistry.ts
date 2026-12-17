import type { Ref } from 'vue';
import type {
    FilterOption,
    FilterSuggest,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { useBranchFilterOptions } from '../composables/useBranchFilterOptions';
import { useCustomerManagerFilterOptions } from '../composables/useCustomerManagerFilterOptions';
import { useDepartmentFilterOptions } from '../composables/useDepartmentFilterOptions';
import { useManagerFilterOptions } from '../composables/useManagerFilterOptions';
import {
    useOrganizationFilterOptions,
    useOrganizationErpFilterOptions,
    useOrganizationNameFilterOptions,
} from '../composables/useOrganizationFilterOptions';
import { useSalesChannelFilterOptions } from '../composables/useSalesChannelFilterOptions';
import {
    useTerritoryAssigneeFilterOptions,
    useTerritoryHeadFilterOptions,
} from '../composables/useTerritoryFilterPeople';
import { customerGroupSuggest, customerSuggest } from './customersSuggest';
import { brandSuggest } from './brandSuggest';
import { partnerSuggest } from './partnerSuggest';
import { territorySuggest } from './territorySuggest';
import { tradingPointSuggest } from './tradingPointSuggest';

export type EntityKey =
    | 'customer'
    | 'customerGroup'
    | 'tradingPoint'
    | 'partner'
    | 'administrator'
    | 'customerManager'
    | 'organization'
    | 'organizationByName'
    | 'organizationByErpId'
    | 'product'
    | 'manufacturer'
    | 'brand'
    | 'warehouse'
    | 'branch'
    | 'department'
    | 'salesChannel'
    | 'territory'
    | 'territoryHead'
    | 'territoryAssignee'
    | 'orderStatus';

// options: a shared list; lookup: a server typeahead; enum: a fixed list the list itself owns;
// report: only the analytics reports filter it, through their name lookup.
export type EntitySource =
    | { kind: 'options'; options: () => Ref<FilterOption[]> }
    | {
          kind: 'lookup';
          lookup: () => FilterSuggest;
          groupsLookup?: () => FilterSuggest;
          tokenValues?: boolean;
      }
    | { kind: 'enum' }
    | { kind: 'report' };

export interface EntityFilterSpec {
    labelKey: string;
    source: EntitySource;
    // The canonical server field of the entity; a list whose GraphQL names it differently passes its own `serverField`.
    serverField: string;
    exclude: boolean;
    nullable: boolean;
    groups: boolean;
    // Column field names a table uses for this entity; the guard test requires the registry for them.
    fields: string[];
}

const spec = (
    key: string,
    source: EntitySource,
    serverField: string,
    fields: string[],
    nullable: boolean,
    groups = false,
): EntityFilterSpec => ({
    labelKey: `ui.entityFilter_${key}`,
    source,
    serverField,
    exclude: true,
    nullable,
    groups,
    fields,
});

const options = (use: () => Ref<FilterOption[]>): EntitySource => ({
    kind: 'options',
    options: use,
});

export const ENTITY_FILTERS: Record<EntityKey, EntityFilterSpec> = {
    customer: spec(
        'customer',
        {
            kind: 'lookup',
            lookup: () => customerSuggest('shortName'),
            groupsLookup: customerGroupSuggest,
        },
        'shortName',
        ['customer', 'shortName'],
        false,
        true,
    ),
    customerGroup: spec(
        'customerGroup',
        {
            kind: 'lookup',
            lookup: customerGroupSuggest,
            groupsLookup: customerGroupSuggest,
            tokenValues: true,
        },
        'shortName',
        ['group', 'customerGroup'],
        false,
        true,
    ),
    tradingPoint: spec(
        'tradingPoint',
        { kind: 'lookup', lookup: tradingPointSuggest, tokenValues: true },
        'tradingPointId',
        ['tradingPoint', 'pointOfSale'],
        true,
    ),
    partner: spec(
        'partner',
        { kind: 'lookup', lookup: partnerSuggest, tokenValues: true },
        'partnerId',
        ['partner'],
        true,
    ),
    administrator: spec(
        'administrator',
        options(useManagerFilterOptions),
        'administratorId',
        [
            'administrator',
            'placedBy',
            'createdBy',
            'requestedBy',
            'changedBy',
            'granteeName',
            'managerName',
            'owner',
            'initiator',
        ],
        true,
    ),
    customerManager: spec(
        'customerManager',
        options(useCustomerManagerFilterOptions),
        'managerErpId',
        ['manager', 'counterpartyManager', 'customerManager'],
        true,
    ),
    organization: spec(
        'organization',
        options(useOrganizationFilterOptions),
        'organizationId',
        ['organization'],
        false,
    ),
    organizationByName: spec(
        'organizationByName',
        options(useOrganizationNameFilterOptions),
        'organization',
        ['organizationName'],
        false,
    ),
    organizationByErpId: spec(
        'organizationByErpId',
        options(useOrganizationErpFilterOptions),
        'organizationErpId',
        ['organizationErpId'],
        false,
    ),
    product: spec('product', { kind: 'report' }, 'product', ['product'], false, true),
    manufacturer: spec(
        'manufacturer',
        { kind: 'report' },
        'manufacturer',
        ['manufacturer'],
        true,
        true,
    ),
    brand: spec(
        'brand',
        { kind: 'lookup', lookup: brandSuggest, tokenValues: true },
        'brand',
        ['brand'],
        false,
    ),
    warehouse: spec('warehouse', { kind: 'report' }, 'warehouse', ['warehouse'], true),
    branch: spec('branch', options(useBranchFilterOptions), 'branchId', ['branch'], true),
    department: spec(
        'department',
        options(useDepartmentFilterOptions),
        'departmentErpId',
        ['department'],
        true,
    ),
    salesChannel: spec(
        'salesChannel',
        options(useSalesChannelFilterOptions),
        'channelId',
        ['salesChannel'],
        false,
    ),
    territory: spec(
        'territory',
        { kind: 'lookup', lookup: territorySuggest, tokenValues: true },
        'territory',
        ['partnerTerritory'],
        false,
    ),
    territoryHead: spec(
        'territoryHead',
        options(useTerritoryHeadFilterOptions),
        'headId',
        ['head'],
        false,
    ),
    territoryAssignee: spec(
        'territoryAssignee',
        options(useTerritoryAssigneeFilterOptions),
        'assigneeId',
        ['assignee'],
        false,
    ),
    orderStatus: spec('orderStatus', { kind: 'enum' }, 'state', ['state', 'orderStatus'], false),
};
