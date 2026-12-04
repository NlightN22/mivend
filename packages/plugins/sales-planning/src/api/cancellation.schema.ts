// SDL fragment composed in admin.schema.ts.
export const cancellationSdl = `
    enum SalesPlanCancellationStatus {
        pending
        approved
        rejected
        returned
        stale
    }

    "A request to cancel the approved version; only the approvals service decides it."
    type SalesPlanCancellation {
        id: ID!
        "Digits only."
        number: String!
        versionId: ID!
        status: SalesPlanCancellationStatus!
        "Shown to readers of the whole plan only, like the comment."
        reason: String
        comment: String
        "The service settled it without a step."
        auto: Boolean!
        createdAt: DateTime!
        decidedAt: DateTime
    }

    type SalesPlanCancellationState {
        "True for the plan owner or the company-wide scope with the submit right, while an approved version is active, the period is not over and nothing waits."
        canCancel: Boolean!
        "The newest request of the plan."
        cancellation: SalesPlanCancellation
    }

    extend type Query {
        salesPlanCancellationState(planId: ID!): SalesPlanCancellationState!
    }

    extend type Mutation {
        "Asking again while a request waits returns that request."
        requestSalesPlanCancellation(planId: ID!, reason: String!): SalesPlanCancellation!
    }
`;
