import type { Finding } from '@mivend/plugin-checks';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import type { OrderCheckData } from './order-check-data';

export const CONTRACT_SIGNED_COPY_REQUIRED = 'contract.signed-copy-required';

// Off until a policy row turns it on; unknown (no contract resolved) is never flagged.
export function evaluateContractSignedCopy(
    _subject: OrderCheckSubject,
    data: OrderCheckData,
): Finding[] {
    if (data.orderContractSignedCopyVerified !== false) return [];
    return [
        {
            severity: 'error',
            messageKey: 'contract.signed-copy-required.missing',
            facts: { reason: 'no-verified-signed-copy', contractErpId: data.orderContractErpId },
        },
    ];
}
