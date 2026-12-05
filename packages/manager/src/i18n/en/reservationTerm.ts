export default {
    card: {
        title: 'Reservation term',
        endsAt: 'Reserved until {date}',
        extension: 'Extension to {date}, {days} days in total',
        confirmation: 'Confirmation: reservation for {days} days',
        reason: 'Reason',
        number: 'Request {number}',
        pendingHint: 'Nothing changes until the approvals service decides.',
        resend: 'Send again',
        resendFailed: 'Could not send the request again',
    },
    confirm: {
        reason: 'Reason (optional)',
        hint: 'The term goes to the approvals service; the order is reserved once it is approved.',
    },
    extend: {
        current: 'Reserved until {date} now',
        newDate: 'New end date',
        reason: 'Reason',
        submit: 'Send for approval',
        incomplete: 'Enter the new end date and a reason',
    },
    list: { until: 'Reserved until {date}' },
    status: {
        submitted: 'Waiting for approval',
        approved: 'Approved',
        rejected: 'Rejected',
        returned: 'Returned',
        cancelled: 'Cancelled',
        failed: 'Not sent',
    },
    failure: {
        delivery: 'The approvals service did not accept the request. You can send it again.',
        'rejected-body':
            'The approvals service refused the request data. Correct it and send again.',
        'total-above-cap':
            'The whole reservation would be longer than the approvals service allows. Request a shorter term.',
    },
    notApplied: {
        'awaiting-other-approval':
            'The other approval is still open: the reservation will be made with this term once it passes.',
        'withdrawn-by-release':
            'The reservation was released by staff, so the approved term was not applied.',
        'order-cancelled': 'The order was cancelled, so the approved term was not applied.',
        'no-active-reservation':
            'There is no active reservation any more, so the approved term was not applied.',
        'already-longer': 'The reservation already ends later than the approved date.',
        'date-passed': 'The approved date had already passed. Request a new one.',
        'reserve-refused': 'The term was approved, but the order could not be reserved.',
    },
    error: {
        alreadyRequested:
            'A reservation term request of this order is already waiting for approval.',
        noReservation: 'The order has no active reservation to extend.',
        dateNotLater: 'The new end date must be after today and after the current end date.',
        tooLong: 'The whole reservation cannot be longer than 365 days.',
        noErpId: 'Your account has no ERP user, so the term cannot be sent for approval.',
        notResendable: 'This request cannot be sent again.',
    },
};
