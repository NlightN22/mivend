export default {
    open: 'Allocate',
    title: 'Allocate {name}',
    total: 'To distribute: {amount}',
    methodLabel: 'Method',
    method: {
        weights: 'By weights',
        history: 'By past fact',
        seasonality: 'By the same months of last year',
        even: 'Evenly',
        manual: 'By hand',
    },
    hint: {
        weights:
            'Each child gets a share in proportion to the weight you enter; a child without a weight gets nothing.',
        history: 'Each child gets a share in proportion to its fact over the period you choose.',
        seasonality:
            'Each child gets a share in proportion to its fact over the same dates one year before the plan.',
        even: 'Every child gets the same amount; the last units go to children in alphabetical order.',
        manual: 'You type the amounts; whatever is left stays undistributed and blocks approval unless kept as a reserve.',
    },
    basisLabel: 'Fact basis',
    basis: { plan: 'Basis of the plan', orders: 'Orders', sales: 'Sales net of returns' },
    from: 'Period from',
    to: 'Period to',
    weightPlaceholder: 'Weight',
    amountPlaceholder: 'Amount',
    reserveLabel: 'Reserve',
    reservePlaceholder: '0.00',
    reserveRow: 'Reserve',
    col: { subject: 'Line', current: 'Now', proposed: 'After', share: 'Share' },
    remainder:
        'Not distributed: {amount}. Approval is blocked until it is distributed or kept as a reserve.',
    preview: 'Calculate',
    apply: 'Apply',
    error: {
        ALLOCATION_STALE: 'The line or its children changed. Calculate again.',
        HISTORY_UNAVAILABLE: 'The past fact cannot be read.',
        NO_BASIS: 'Every figure is zero, so there is nothing to divide by.',
        NO_CHILDREN: 'The line has no children to allocate to.',
        RESERVE_NOT_ALLOWED: 'The planning model of this plan does not allow a reserve.',
        RESERVE_EXCEEDS_AMOUNT: 'The reserve is larger than the amount.',
        MANUAL_EXCEEDS_AMOUNT: 'The typed amounts and the reserve are larger than the line.',
        INVALID_WEIGHT: 'A weight must be a whole number, zero or more.',
        METRIC_NOT_ADDITIVE: 'This measure is not additive, so it is not allocated.',
        INVALID_INPUT: 'Check the amounts: they must be numbers.',
        UNKNOWN: 'The allocation was not done. Check the inputs and try again.',
    },
    reserveColumn: 'Reserve',
    blocked: {
        message:
            'Allocate the remainder to the children or keep it as a reserve, then submit again.',
    },
};
