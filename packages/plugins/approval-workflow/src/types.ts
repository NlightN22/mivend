export interface WorkflowStepDefinition {
    order: number;
    role: string;
    requiredPermission: string;
    escalatesTo: string[];
}

export type ApprovalStepDecision = 'approved' | 'rejected';

// Search matches only the request id: customer/order names are resolved client-side, so there is
// no server-side text index to filter them without an extra join.
export interface ApprovalListOptions {
    take?: number;
    skip?: number;
    search?: string;
    requestTypes?: string[];
    excludeRequestTypes?: string[];
    statuses?: string[];
    excludeStatuses?: string[];
    // The empty string is the "Not specified" member (no requester).
    requestedByAdministratorIds?: string[];
    excludeRequestedByAdministratorIds?: string[];
    // Resolved against the viewer in the service, never a client-supplied id.
    requestedByMe?: boolean;
    // createdFrom is inclusive, createdTo exclusive.
    createdFrom?: Date;
    createdTo?: Date;
    sortField?: string;
    sortDir?: string;
    // Set by the resolver from PriceTypeAccessService; never a client argument.
    allowedPriceTypeCodes?: string[];
}

export const loggerCtx = 'ApprovalWorkflowPlugin';

// Concurrent decide() on the same ApprovalRequest is an expected race, not a server fault;
// callers must map it to a conflict response instead of a generic 500.
export class ApprovalConcurrencyError extends Error {
    constructor(requestId: string) {
        super(
            `ApprovalRequest ${requestId} was modified concurrently by another decision — refresh and retry`,
        );
        this.name = 'ApprovalConcurrencyError';
    }
}
