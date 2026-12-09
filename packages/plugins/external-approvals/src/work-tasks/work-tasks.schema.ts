import { gql } from 'graphql-tag';

export const workTasksSchema = gql`
    enum WorkTaskScope {
        mine
        initiated
    }

    enum WorkTaskState {
        open
        completed
    }

    type WorkTask {
        approvalId: String!
        taskId: String!
        step: String
        title: String!
        approvalType: String!
        source: String!
        documentId: String
        documentNumber: String
        counterparty: String
        initiatorId: String
        initiatorName: String
        createdAt: String
        dueDate: String
        overdue: Boolean!
        waitingFor: String
        number: String
        outcome: String
        finishedAt: String
        "Card in the approvals service."
        cardUrl: String
    }

    type WorkTaskPage {
        "False when the approvals service is not configured; the portal hides the block."
        available: Boolean!
        items: [WorkTask!]!
        nextCursor: String
    }

    extend type Query {
        "The signed-in administrator's own approval tasks, read from the approvals service by server key; no person argument exists."
        myWorkTasks(
            scope: WorkTaskScope!
            state: WorkTaskState
            q: String
            cursor: String
            size: Int
        ): WorkTaskPage!
    }
`;
