import { addDays } from './contract-term';

export interface RenewableContract {
    isActive: boolean;
    autoRenewal: boolean;
    renewalNoticeDays: number | null;
    validTo: string | null;
    finishedOn: string | null;
}

// A running contract whose last refusal day has passed renews; an already ended one is left to staff.
export function isDueForAutoRenewal(contract: RenewableContract, today: string): boolean {
    if (!contract.isActive || !contract.autoRenewal || contract.finishedOn) return false;
    if (contract.validTo === null || contract.renewalNoticeDays === null) return false;
    return (
        contract.validTo >= today && addDays(contract.validTo, -contract.renewalNoticeDays) < today
    );
}
