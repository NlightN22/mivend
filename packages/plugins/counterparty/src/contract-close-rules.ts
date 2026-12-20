export type ContractCloseReason =
    | 'open-debt'
    | 'open-documents'
    | 'open-rebate-agreement'
    | 'open-special-terms'
    | 'open-limit-change';

export interface ClosableContract {
    isActive: boolean;
    autoRenewal: boolean;
    validTo: string | null;
    finishedOn: string | null;
}

// The end date is inclusive, so the contract is due from the next business day.
export function isDueForClosing(contract: ClosableContract, today: string): boolean {
    return (
        contract.isActive &&
        !contract.autoRenewal &&
        !contract.finishedOn &&
        contract.validTo !== null &&
        contract.validTo < today
    );
}

// A finished contract whose term runs again, or now renews by itself, is no longer finished.
export function isDueForReopening(contract: ClosableContract, today: string): boolean {
    return (
        contract.finishedOn !== null &&
        (contract.autoRenewal || (contract.validTo !== null && contract.validTo >= today))
    );
}
