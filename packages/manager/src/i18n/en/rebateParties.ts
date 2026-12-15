export default {
    recipient: {
        label: 'Bonus recipient',
        missing: 'No recipient is named: the settlement will not be transferred to the ERP.',
        departed:
            'This counterparty no longer belongs to the partner: the settlement will not be transferred.',
        choose: 'Choose the recipient',
        change: 'Change the recipient',
        search: 'Counterparty name or tax id',
        nothing: 'No counterparties found',
        select: 'Select',
        cancel: 'Cancel',
    },
    publication: {
        internal: 'Internal: the client does not see it',
        published: 'Marked to be shown to the client',
        publish: 'Show to the client',
        unpublish: 'Make internal',
        notShownYet: 'The client portal does not show programs yet; this records the decision.',
    },
    errors: {
        RECIPIENT_NOT_OF_PARTNER: 'The counterparty does not belong to this partner.',
        RECIPIENT_LOCKED:
            'A settlement is already calculated for this recipient, so it cannot be changed.',
        NOT_EDITABLE: 'The recipient is fixed with the approved version.',
        NOT_PUBLISHABLE: 'Only an approved program can be shown to the client.',
        FAILED: 'The change was not saved. Try again.',
    },
};
