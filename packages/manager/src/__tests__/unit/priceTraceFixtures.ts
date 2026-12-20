import type { LineDecisionTrace, TraceCandidate } from '../../api/orderLineDecisionTrace';

export function candidate(over: Partial<TraceCandidate> = {}): TraceCandidate {
    return {
        kind: 'ladder',
        ruleId: 'rule-a',
        ruleVersion: 'v1',
        percent: 5,
        applicable: true,
        reason: 'lower-percent',
        have: null,
        need: null,
        step: 'operative',
        stepWinner: false,
        runningPrice: null,
        ...over,
    };
}

export function trace(over: Partial<LineDecisionTrace> = {}): LineDecisionTrace {
    return {
        orderLineId: 'l1',
        confirmationNo: 1,
        confirmedAt: '2026-12-01T10:00:00Z',
        isCurrentSet: true,
        kind: 'ladder',
        ruleId: 'rule-a',
        ruleVersion: 'v1',
        setterErpId: null,
        priceTypeCode: 'price-type-wholesale',
        basePrice: 10000,
        percent: 5,
        unitPrice: 9500,
        storedUnitPrice: 9500,
        captureMismatch: false,
        matchesCurrentPrice: true,
        setMatchesCurrentPrices: true,
        quantity: 2,
        unitAmount: 500,
        lineAmount: 1000,
        orderDiscountShare: 0,
        candidatesTruncated: false,
        candidates: [],
        ...over,
    };
}
