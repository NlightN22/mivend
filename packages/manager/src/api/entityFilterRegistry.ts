export type EntityKey =
    | 'customer'
    | 'tradingPoint'
    | 'orderManager'
    | 'customerManager'
    | 'organization'
    | 'product'
    | 'manufacturer'
    | 'warehouse'
    | 'branch'
    | 'department'
    | 'orderStatus'
    | 'salesChannel';

export interface EntityFilterSpec {
    labelKey: string;
    exclude: boolean;
    nullable: boolean;
    groups: boolean;
    // Column field names a table uses for this entity; the guard test requires the registry for them.
    fields: string[];
}

const spec = (
    key: string,
    fields: string[],
    nullable: boolean,
    groups = false,
): EntityFilterSpec => ({
    labelKey: `ui.entityFilter_${key}`,
    exclude: true,
    nullable,
    groups,
    fields,
});

export const ENTITY_FILTERS: Record<EntityKey, EntityFilterSpec> = {
    customer: spec('customer', ['customer', 'shortName'], false, true),
    tradingPoint: spec('tradingPoint', ['tradingPoint', 'pointOfSale'], true),
    orderManager: spec(
        'orderManager',
        ['orderManager', 'placedBy', 'createdBy', 'requestedBy', 'changedBy', 'granteeName'],
        true,
    ),
    customerManager: spec(
        'customerManager',
        ['manager', 'counterpartyManager', 'customerManager', 'managerName'],
        true,
    ),
    organization: spec('organization', ['organization'], false),
    product: spec('product', ['product'], false, true),
    manufacturer: spec('manufacturer', ['manufacturer'], true, true),
    warehouse: spec('warehouse', ['warehouse'], true),
    branch: spec('branch', ['branch'], true),
    department: spec('department', ['department'], true),
    salesChannel: spec('salesChannel', ['salesChannel'], false),
    orderStatus: spec('orderStatus', ['state', 'orderStatus'], false),
};
