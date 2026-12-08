import { DashboardAlertDefinition, api, graphql } from '@vendure/dashboard';

import { managerRejectedApprovalsLink } from './issue-links.js';

const approvalErrorsDocument = graphql(`
    query ExternalApprovalErrorsForAlert {
        externalApprovalHealth {
            results {
                errors
            }
        }
    }
`);

export const approvalResultErrorsAlert: DashboardAlertDefinition<number> = {
    id: 'external-approval-result-errors',
    check: async () => {
        try {
            const data = await api.query(approvalErrorsDocument);
            return data.externalApprovalHealth.results.errors;
        } catch {
            // Fail closed like the other integration checks: never crash the shell.
            return 0;
        }
    },
    shouldShow: count => (count ?? 0) > 0,
    severity: 'error',
    title: count =>
        `${count ?? 0} approval result(s) were rejected by the parser in the last 7 days`,
    description: () =>
        'Approval results that could not be applied. They are listed with the other inbound errors in the manager portal.',
    actions: [
        {
            label: 'View inbound errors',
            onClick: ({ dismiss }) => {
                dismiss();
                window.location.href = managerRejectedApprovalsLink(window.location.origin);
            },
        },
    ],
    recheckInterval: 60_000,
};
