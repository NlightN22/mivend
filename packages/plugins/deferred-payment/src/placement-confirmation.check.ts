import type { Finding } from '@mivend/plugin-checks';

import type {
    CreditPlacementCase,
    CreditPlacementInput,
    PlacementCase,
    PlacementCaseKey,
} from './placement-cases';

export const PLACEMENT_CONFIRMATION_MESSAGE_KEY = 'payment.confirmation.case';

export function isSameCase(a: PlacementCaseKey, b: PlacementCaseKey): boolean {
    return a.form === b.form && a.fulfillment === b.fulfillment && a.terms === b.terms;
}

// A fact only: the order being placed falls into this case. The consequence is the case's policy row.
export function evaluatePlacementCase(
    own: PlacementCase,
    input: PlacementCaseKey | null | undefined,
): Finding[] {
    if (!input || !isSameCase(own, input)) return [];
    return [
        {
            severity: 'info',
            messageKey: PLACEMENT_CONFIRMATION_MESSAGE_KEY,
            facts: { form: own.form, fulfillment: own.fulfillment, terms: own.terms },
        },
    ];
}

export const CREDIT_PLACEMENT_MESSAGE_KEY = 'payment.credit.case';

// A fact only: the order falls into this credit reason. The consequence is the case's policy row.
export function evaluateCreditPlacementCase(
    own: CreditPlacementCase,
    input: Partial<CreditPlacementInput> | null | undefined,
): Finding[] {
    if (!input || input.reason !== own.reason) return [];
    return [
        {
            severity: 'info',
            messageKey: CREDIT_PLACEMENT_MESSAGE_KEY,
            facts: { reason: own.reason },
        },
    ];
}
