export interface SelectableContract {
    erpId: string | null;
    counterpartyId: string;
    organizationId: string;
    isActive: boolean;
    validTo?: string | null;
}

export function isSelectableContract(
    contract: SelectableContract | null | undefined,
    counterpartyId: string,
): contract is SelectableContract & { erpId: string } {
    return (
        !!contract &&
        contract.erpId !== null &&
        contract.isActive &&
        contract.counterpartyId === counterpartyId &&
        contract.organizationId.length > 0
    );
}

// The one rule for "which contract applies": valid selection, else main, else the later end date
// (no end date is the latest), then the lowest erpId; null blocks.
export function chooseOrderContract<T extends SelectableContract>(
    counterpartyId: string,
    selected: T | null | undefined,
    main: T | null | undefined,
    candidates: readonly T[] = [],
): (T & { erpId: string }) | null {
    if (isSelectableContract(selected, counterpartyId)) return selected as T & { erpId: string };
    if (isSelectableContract(main, counterpartyId)) return main as T & { erpId: string };
    const ranked = candidates
        .filter(c => isSelectableContract(c, counterpartyId))
        .sort(
            (a, b) =>
                compareEnd(b.validTo, a.validTo) || (a.erpId ?? '').localeCompare(b.erpId ?? ''),
        );
    return (ranked[0] as (T & { erpId: string }) | undefined) ?? null;
}

function compareEnd(a: string | null | undefined, b: string | null | undefined): number {
    if (!a || !b) return Number(!a) - Number(!b);
    return a.localeCompare(b);
}
