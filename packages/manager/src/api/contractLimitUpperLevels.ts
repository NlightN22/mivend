import type { LimitChangePreviewView } from './contractLimitChange';

export type MainContractState = 'added' | 'addable' | 'unavailable';

type PartnerStep = NonNullable<LimitChangePreviewView['upperLevels']['partner']>;

export interface PartnerCreditLink {
    path: string;
    query: Record<string, string>;
}

// The partner card opens its credit request prefilled with these figures.
export function partnerCreditLink(step: PartnerStep): PartnerCreditLink | null {
    if (!step.partnerId) return null;
    const query: Record<string, string> = { tab: 'finance' };
    if (step.requiredAmount !== null) query.creditAmount = String(Number(step.requiredAmount));
    if (step.requiredTermDays !== null) query.creditDays = String(step.requiredTermDays);
    return { path: `/partners/${step.partnerId}`, query };
}
