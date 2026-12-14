export default {
    title: 'Request limit change for contract {number}',
    intro: 'The request goes to approval. The current limit and term stay in force until it is approved.',
    now: 'Now: limit {limit}, term {days}',
    newLimit: 'New limit, {currency}',
    newDays: 'New payment term, days',
    removeContract: 'Remove this contract from the request',
    problem: {
        limit: 'Enter an amount in whole units, up to 2 decimals',
        days: 'Enter whole days from 0 to 36500',
    },
    alsoChange: 'Also change another contract of this counterparty',
    alsoChangeHint:
        'Moving a limit between contracts needs both in one request: lower one and raise the other.',
    pickContract: 'Choose a contract…',
    totalTitle: 'Effect on the counterparty total',
    totalLimit: 'Limit: {from} → {to}',
    totalDays: 'Payment term: {from} → {to} days',
    violationsTitle: 'The request cannot be sent yet',
    violation: {
        PARTNER_AMOUNT_EXCEEDED:
            'The limits of the counterparties of the partner would exceed the partner total by {excess}.',
        PARTNER_TERM_EXCEEDED: 'The payment term would exceed the partner term by {excess} days.',
        COUNTERPARTY_DAYS_EXCEEDED:
            'Contract "{name}" would have {requested} days, which is {excess} more than the counterparty term of {cap} days.',
        OTHER: 'The request breaks a higher limit by {excess}.',
    },
    upper: {
        mainRaise:
            'A contract cannot have more days than the counterparty, whose term is set by the main contract "{name}". Raise its days in this same request.',
        mainAdd: 'Add the main contract and set {days} days',
        mainSet: 'Set {days} days on the main contract',
        mainUnavailable:
            'The counterparty term is set by the main contract, and there is none here that can be changed: it is not set in the ERP, is terminated, has not arrived from it yet or uses another currency. Until that is fixed in the ERP, this term cannot be requested.',
        mainLowered:
            'This request lowers the days of the main contract: lower the other contracts in the same request, or leave the main contract as it is.',
        partnerFirst:
            'Partner limits cannot be changed from a contract request. A separate partner request comes first; send this request after it is approved.',
        partnerNeed: 'The partner request needs:',
        needAmount: 'a limit of at least {amount};',
        needDays: 'a term of at least {days} days.',
        partnerOpen:
            'Partner request {number} is already waiting for approval. Send this request after it is decided.',
        openPartner: 'Open the partner request with these figures (new tab)',
        blocked: {
            NO_RIGHT:
                'You have no right to change partner limits. The partner request is sent by someone with the right to edit partners (by default a department head or the general director) whom the person responsible for the partner reports to.',
            OUT_OF_SCOPE:
                'The person responsible for the partner does not report to you, so you cannot change the limits of this partner. Ask their head or the general director to send the partner request.',
            NO_ERP_ID:
                'Your account is not linked to the ERP, so a request cannot be sent for approval. Ask an administrator.',
        },
    },
    previewFailed: 'Could not check the request against the higher limits. Try again.',
    checking: 'Checking the request…',
    nothingChanged: 'Enter a new limit or term to continue.',
    justification: 'Commercial justification',
    justificationHint:
        'Say why the limit or term has to change, what turnover you expect and why, how the client pays, and what happens without the change.',
    justificationCount: '{count} of at least {min} characters',
    justificationShort: 'Write at least {min} characters: a concrete reason, not a formality.',
    justificationPlaceholder: 'Replace every section in angle brackets with your own words.',
    insertTemplate: 'Insert template',
    showExample: 'Example of a good justification',
    hideExample: 'Hide the example',
    template: `Reason for the change:
<why the limit or the term has to change now>

Expected turnover per month and why:
<amount per month and what it rests on: regular orders, a new shop, a project, the season>

Payment discipline of the client:
<how the client has paid so far: on time, delays, current overdue>

If the limit is not raised:
<what we lose: orders on hold, a lost deal, a client moving to another supplier>`,
    example: `Counterparty A has been a regular wholesale client for two years. We ask to raise the limit from 1,000,000 to 1,500,000 and the payment term from 14 to 21 days.

The client opened a second shop and now orders about 1,200,000 per month instead of 800,000, so its orders regularly hit the current limit. Expected turnover is 1,200,000 per month for the next six months, confirmed by the signed supply plan.

The last 12 months passed without overdue; the longest delay was 3 days.

Without the change about 3 orders a month stay on hold until payment, and the client may move part of its purchases to another supplier.`,
    picture: {
        title: 'Client picture',
        hint: 'These figures are shown to the approvers together with your request.',
        loading: 'Loading the client picture…',
        failed: 'Could not load the client picture. You can still send the request.',
        debt: 'Debt',
        overdue: 'Overdue',
        overdueValue: '{amount}, up to {days} days ({count} documents)',
        noOverdue: 'None',
        turnover: 'Turnover, 12 months',
        averageCheck: 'Average check',
        limitUsed: 'Limit used',
        limitUsedValue: '{percent}% of {limit}',
        noLimit: 'No limit',
        openDeferred: 'Open deferred orders: {amount}',
        dynamics: 'Turnover, last 30 days against the 30 before',
        prev30: 'Previous 30 days',
        last30: 'Last 30 days',
        series: 'Turnover by month, last 12 months',
        seriesUnavailable: 'The monthly series is unavailable.',
    },
    cancel: 'Cancel',
    send: 'Send for approval',
    sendFailed: 'Could not send the request',
    sent: 'Request {number} is sent for approval',
    requestsTitle: 'Limit change requests',
    requestsFailed: 'Could not load the requests',
    requestsEmpty: 'No limit change requests for this contract.',
    requestNumber: 'Request {number}',
    decided: 'Decided {date}',
    staleHint: 'Not applied: the situation changed before the decision.',
    stale: {
        CONTRACT_MISSING: 'Contract "{name}" no longer exists.',
        BASELINE_CHANGED: {
            amount: 'The limit of contract "{name}" ({number}) changed in the ERP after the request was filed.',
            days: 'The payment term of contract "{name}" ({number}) changed in the ERP after the request was filed.',
        },
        CAP_EXCEEDED: {
            partner: {
                amount: "Together with other approved changes, the limits of the partner's counterparties would exceed the partner total by {excess}.",
                days: 'The payment term would exceed the partner term by {excess} days.',
            },
            counterparty: {
                days: 'Contract "{name}" would exceed the counterparty term by {excess} days.',
            },
            hidden: 'Together with other approved changes, the request would break a higher limit.',
        },
    },
    status: {
        submitted: 'On approval',
        approved: 'Approved',
        rejected: 'Rejected',
        returned: 'Returned',
        cancelled: 'Cancelled',
        stale: 'Out of date',
        unknown: 'Unknown status',
    },
    figure: {
        total: 'Counterparty total',
        limit: 'Limit {from} → {to}',
        days: 'Term {from} → {to} days',
    },
};
