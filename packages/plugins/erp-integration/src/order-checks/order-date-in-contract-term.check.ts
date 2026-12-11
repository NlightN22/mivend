import type { Finding } from '@mivend/plugin-checks';
import { contractStatus } from '@mivend/plugin-counterparty';
import type { OrderCheckSubject } from '@mivend/plugin-reservation';

import { lineOrganization, organizationRef } from './order-check-data';
import type { OrderCheckData } from './order-check-data';

export const ORDER_DATE_IN_CONTRACT_TERM = 'erp.order-date-in-contract-term';

// The order's contract is judged alone when it is among the line's contracts, else all of them.
// A contract with no term never triggers; a missing or inactive contract is the neighbour check's finding.
export function evaluateOrderDateInContractTerm(
    subject: OrderCheckSubject,
    data: OrderCheckData,
): Finding[] {
    const findings: Finding[] = [];
    for (const line of subject.lines) {
        const own = lineOrganization(line, data);
        if (!own) continue;
        const contracts = (data.contractTerms.get(own.organizationId) ?? [])
            .map(term => ({ ...term, status: contractStatus(term, data.orderDay, 0) }))
            .filter(c => c.status !== 'terminated');
        if (contracts.length === 0) continue;
        const orderContractId = data.orderContractErpId;
        const ownContract = orderContractId
            ? contracts.filter(c => c.erpId === orderContractId)
            : [];
        const judged = ownContract.length > 0 ? ownContract : contracts;
        if (judged.some(c => c.status !== 'upcoming' && c.status !== 'expired')) continue;
        findings.push({
            severity: 'warning',
            lineRef: line.lineId,
            messageKey: 'erp.order-date-in-contract-term.outside',
            facts: {
                reason: 'order-date-outside-contract-term',
                productErpId: own.productErpId,
                sku: line.sku,
                orderDay: data.orderDay,
                organization: organizationRef(own.organizationId, data),
                contracts: judged.map(c => ({
                    erpId: c.erpId,
                    validFrom: c.validFrom,
                    validTo: c.validTo,
                    status: c.status,
                })),
            },
        });
    }
    return findings;
}
