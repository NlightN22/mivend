export default {
    title: 'Notifications',
    hint: 'Each notification type is sent from its enabling date. Without a date nothing of that type is sent. Clearing the date stops new sends and does not close tasks that are already open.',
    empty: 'No notification types are registered yet',
    loadFailed: 'Could not load the notification types. Check the connection and try again.',
    saveFailed: 'The date could not be saved. Try again.',
    dateLabel: 'Enabling date',
    sentFrom: 'Sent from {date}',
    notSent: 'Not sent: no enabling date',
    clear: 'Clear date',
    types: {
        'contract.signed-copy-block-soon': {
            label: 'Signed copies due before the block',
            description:
                'A Work task for each responsible manager, or the head when there is none, two weeks before the signed-copy check starts blocking: how many active contracts still have no confirmed signed scan.',
        },
        'marketing-budget-exhausted': {
            label: 'Marketing activity budget used up',
            description:
                'Sent to the author of a marketing activity when its budget is spent or cannot take another order; new orders that do not fit no longer get the discount.',
        },
        'reservation-intervention': {
            label: 'Prepaid reservation needs manual intervention',
            description:
                'Staff broadcast when a prepaid reservation expired without being released and the counterparty has no assigned manager.',
        },
        'reservation-erp-owned': {
            label: 'Reservation past its deadline, order is in the ERP',
            description:
                'Staff broadcast when a reservation is still active after its deadline while the order is registered or in progress in the ERP.',
        },
        'reservation-rejected-release': {
            label: 'Reservation released after ERP rejection timeout',
            description:
                'Staff broadcast when a reservation was released because its order stayed rejected by the ERP too long.',
        },
        'reservation-refused': {
            label: 'The order could not be reserved',
            description:
                "Sent to the order's manager, or to every staff member who sees the order when it has none, when a reserve is refused (for example a quantity that is not a multiple of the pack size), with the reason and the lines.",
        },
        'reservation-reconciliation': {
            label: 'Reservation and ERP drift',
            description:
                'Staff broadcast when a reconciliation finds a difference between our reservations and the ERP.',
        },
        'reservation-ending-digest': {
            label: 'Reservations ending soon',
            description:
                'A daily list for the manager of the orders whose reservation ends in the next days.',
        },
        'reservation-overdue-digest': {
            label: 'Reservations held past their end',
            description:
                "A daily list for the head of the order's manager: reservations whose end has passed and which are still held.",
        },
        'reservation-prepaid-release-digest': {
            label: 'Prepaid reservations released',
            description:
                'A daily list for the manager of prepaid reservations released long after their end: reserve again or refund.',
        },
        'contract-commitment-shortfall': {
            label: 'Contract commitment behind plan',
            description:
                'A daily check of each live contract commitment against its linear plan: a reminder to the client manager when it stands below 70% of the plan to date, repeated every 14 days.',
        },
        'contract-commitment-shortfall-client': {
            label: 'Counterparty: commitment behind plan',
            description:
                'A message to the counterparty portal users when a commitment stands below 50% of the plan to date.',
        },
        'contract-commitment-forecast': {
            label: 'Contract commitment forecast',
            description:
                'One week before the end of a commitment, a message to the client manager when its projected fulfilment (the actual pace carried to the end date) is below the target. Sent once.',
        },
        'contract-commitment-forecast-client': {
            label: 'Counterparty: commitment forecast',
            description:
                'A message to the counterparty portal users one week before the end of a commitment when its projected fulfilment is below the target. Sent once.',
        },
        'contract-commitment-unreachable': {
            label: 'Contract commitment unreachable',
            description:
                'A message to the client manager when the pace needed to meet a commitment is more than twice the actual pace: a decision on the contract is needed.',
        },
        'order-cancel-warning': {
            label: 'Order cancellation warning',
            description:
                'A message to the counterparty one day before an unreserved order is cancelled automatically.',
        },
        'reservation-released': {
            label: 'Counterparty: reservation released',
            description:
                'A message to the counterparty when a reservation is released automatically.',
        },
        'order-cancellation': {
            label: 'Order cancellation problems',
            description:
                'Staff broadcast about a cancellation that could not be completed or needs attention.',
        },
        'erp-reconciliation': {
            label: 'ERP reconciliation drift',
            description:
                'A notice to the administrator who started an ERP reconciliation when it finds a new difference.',
        },
        'point-confirmation-expired': {
            label: 'Order waiting for a delivery site confirmation has expired',
            description:
                'Staff broadcast when an order passed its validity period while its delivery site is unconfirmed and could not be cancelled automatically.',
        },
        'trading-point-change': {
            label: 'Trading point change awaits a decision',
            description:
                'A portal user asked to change a trading point; the request is sent for approval.',
        },
        'payment-reconciliation': {
            label: 'Payment and ERP drift',
            description:
                'Staff broadcast when a payment reconciliation finds a difference with the ERP.',
        },
        plan: {
            review: {
                label: 'Plan owners: review the plan after a product range change',
                description:
                    "A task for the owner of a territory plan when a product range takes counterparties' products from the territory; it closes when a revision acknowledges the change.",
            },
        },
        territory: {
            unassigned: {
                label: 'Heads: partners without a territory',
                description:
                    'A daily task for the head of the partner owner listing partners that have no territory in a segment.',
            },
            'range-gain': {
                label: 'Heads: products gained by a product territory range',
                description:
                    'A daily task for the head of a product territory listing the territories whose rules give products their saved range does not hold yet.',
            },
            'product-violation': {
                label: 'Heads and assignees: product territory coverage violation',
                description:
                    'A notice to the heads and current assignees of the territories involved when an ERP classification change makes a product territory overlap another, keep products that no longer match its rules or exceed a size limit.',
            },
        },
    },
};
