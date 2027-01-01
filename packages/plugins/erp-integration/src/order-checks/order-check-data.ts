// A type alias, not an interface: it must stay assignable to JSON finding facts.
export type OrganizationRef = { id: string; name: string | null };
export type ContractTerm = {
    erpId: string | null;
    validFrom: string | null;
    validTo: string | null;
    isActive: boolean;
};
export type OrganizationBreakdown = OrganizationRef & { stock: number; hasContract: boolean };

// Everything a provider needs about one order, resolved by ERP ids so the rules stay pure.
export interface OrderCheckData {
    // product ERP id -> organizations of its storage locations at the order warehouse
    storageOrganizations: Map<string, string[]>;
    // organizations of the buyer's own active customer contracts
    contractOrganizations: Set<string>;
    // organization ERP id -> terms of those contracts
    contractTerms: Map<string, ContractTerm[]>;
    // business day of the order's placement (today while it is not placed)
    orderDay: string;
    // ERP id of the contract the order is registered under (selection, else the shared fallback); null when none
    orderContractErpId: string | null;
    // the order contract has a confirmed signed scan; null when no contract is resolved
    orderContractSignedCopyVerified: boolean | null;
    // product ERP id -> organization ERP id -> summed stock (negatives included)
    stockByProduct: Map<string, Map<string, number>>;
    organizationNames: Map<string, string>;
    // product ERP id -> ratio to base of its storage unit; missing or non-positive reads as 1
    storageUnitRatios: Map<string, number>;
    // organization ERP id -> ERP flag; only an explicit false means stock is not controlled
    organizationControlsStock: Map<string, boolean | null>;
    // the ERP's global switch to skip the organization stock check for everyone
    organizationStockIgnoredGlobally: boolean;
}

export function storageUnitRatio(data: OrderCheckData, productErpId: string | null): number {
    const ratio = productErpId ? data.storageUnitRatios.get(productErpId) : undefined;
    return ratio !== undefined && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

// The ERP skips the organization stock check for an organization flagged as not controlled and under the global switch.
export function organizationStockControlled(data: OrderCheckData, organizationId: string): boolean {
    return (
        !data.organizationStockIgnoredGlobally &&
        data.organizationControlsStock.get(organizationId) !== false
    );
}

export function organizationRef(id: string, data: OrderCheckData): OrganizationRef {
    return { id, name: data.organizationNames.get(id) ?? null };
}

export function stockOf(
    data: OrderCheckData,
    productErpId: string,
    organizationId: string,
): number {
    return data.stockByProduct.get(productErpId)?.get(organizationId) ?? 0;
}

export function organizationBreakdown(
    productErpId: string,
    storage: string[],
    data: OrderCheckData,
): OrganizationBreakdown[] {
    return [...storage].sort().map(id => ({
        ...organizationRef(id, data),
        stock: stockOf(data, productErpId, id),
        hasContract: data.contractOrganizations.has(id),
    }));
}

export interface LineOrganization {
    productErpId: string;
    organizationId: string;
    storage: string[];
}

// Null is "unknown, not flagged": no product, no line organization, no storage place at the warehouse,
// or the line organization is not among the storage organizations (a data inconsistency).
export function lineOrganization(
    line: { productErpId: string | null; organizationErpId: string | null },
    data: OrderCheckData,
): LineOrganization | null {
    const { productErpId, organizationErpId } = line;
    if (!productErpId || !organizationErpId) return null;
    const storage = data.storageOrganizations.get(productErpId);
    if (!storage || !storage.includes(organizationErpId)) return null;
    return { productErpId, organizationId: organizationErpId, storage };
}

// What the line's own organization can cover, in variant units; null when it does not limit the line.
export function organizationCap(
    line: { productErpId: string | null; organizationErpId: string | null },
    data: OrderCheckData,
): { pool: string; units: number } | null {
    const own = lineOrganization(line, data);
    if (!own || !organizationStockControlled(data, own.organizationId)) return null;
    const stock = stockOf(data, own.productErpId, own.organizationId);
    return {
        pool: `${own.organizationId}:${own.productErpId}`,
        units: Math.max(0, Math.floor(stock * storageUnitRatio(data, line.productErpId))),
    };
}
