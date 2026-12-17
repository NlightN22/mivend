export default {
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
