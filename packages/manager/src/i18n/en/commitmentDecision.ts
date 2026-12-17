export default {
    title: 'Decision on commitment {number}',
    open: 'Decide',
    decided: 'Decided: {resolution}',
    back: 'Back to the contract',
    intro: 'This commitment cannot be met at the current pace. Choose what happens to the contract. The choice is recorded and the task is closed; limits and the contract itself change only through their own requests.',
    loadFailed: 'Could not load the commitment',
    retry: 'Retry',
    notFound: 'The commitment was not found on this contract',
    notUnreachable:
        'This commitment is not judged unreachable, so there is nothing to decide. The judgement is rewritten daily.',
    figures: {
        title: 'Figures',
        target: 'Target',
        planToDate: 'Plan to date',
        consumed: 'Consumed',
        percent: 'Share of the plan to date',
        requiredPace: 'Needed pace per day',
        actualPace: 'Actual pace per day',
        period: 'Period',
        evaluated: 'Evaluated',
    },
    form: {
        title: 'Resolution',
        resolution: 'What is decided',
        choose: 'Choose a resolution',
        reason: 'Reason',
        reasonRequired: 'Say why the commitment is kept',
        reasonHint: 'Required when the commitment is kept',
        submit: 'Record the decision',
        saveFailed: 'Could not record the decision',
        resolutions: {
            'limits-zeroed': 'Zero the limits',
            terminated: 'Terminate the contract',
            kept: 'Keep the commitment',
        },
        hints: {
            'limits-zeroed':
                'Records that the limits go to zero. Send the change with "Request limit change" below.',
            terminated:
                'Records that the contract is terminated. The termination itself goes through the ERP.',
            kept: 'Records that the commitment stays as it is; a reason is mandatory.',
        },
    },
    recorded: {
        title: 'Decision recorded',
        text: '{resolution}, {date}.',
        reason: 'Reason: {reason}',
    },
    requestLimit: 'Change the limit in the partner request',
    errors: {
        notFound: 'The commitment was not found',
        notUnreachable: 'The commitment is not judged unreachable, nothing to decide',
        alreadyDecided: 'A different decision is already recorded for this commitment',
        reasonRequired: 'Keeping the commitment needs a reason',
        reasonTooLong: 'The reason is too long',
        unknownResolution: 'Unknown resolution',
    },
};
