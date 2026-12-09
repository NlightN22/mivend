// The wording of a contract renewal refusal, shared by the server that throws it and the portal that maps it to a code.
export const RENEWAL_REFUSAL_MESSAGES = {
    terminated: 'A terminated contract cannot be renewed',
    no_term: 'The contract has no term to extend',
    not_after_current: 'The new end date must be after the current end date',
    over_maximum: 'The renewal term exceeds the maximum of',
    not_found: 'Contract not found',
    already_renewed: 'Already renewed by this batch',
} as const;

export type RenewalRefusalCode = keyof typeof RENEWAL_REFUSAL_MESSAGES;

export const overMaximumMessage = (maxMonths: number): string =>
    `${RENEWAL_REFUSAL_MESSAGES.over_maximum} ${maxMonths} months`;

export function renewalRefusalCode(message: string): RenewalRefusalCode | null {
    const hit = (Object.entries(RENEWAL_REFUSAL_MESSAGES) as [RenewalRefusalCode, string][]).find(
        ([, text]) => message.startsWith(text),
    );
    return hit?.[0] ?? null;
}
