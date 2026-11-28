import gql from 'graphql-tag';

export const changeJournalAdminSchema = gql`
    type ChangeJournalEntry {
        id: ID!
        occurredAt: DateTime!
        "administrator, customer, acting (a manager acting as the customer) or system"
        actorType: String!
        userId: ID
        administratorId: ID
        "API operation, REST route or scheduled task that made the change"
        source: String!
        requestId: String
        sessionId: String
        entityType: String!
        entityId: String!
        entityUuid: String
        "insert, update, soft-remove, recover or remove"
        action: String!
        "Field path to { before, after }; a secret field carries only { redacted: true }"
        changes: JSON!
    }

    type ChangeJournalPage {
        items: [ChangeJournalEntry!]!
        totalItems: Int!
    }

    input ChangeJournalFilter {
        entityTypes: [String!]
        excludeEntityTypes: [String!]
        actorTypes: [String!]
        excludeActorTypes: [String!]
        "The empty string stands for entries without a user."
        userIds: [ID!]
        excludeUserIds: [ID!]
        administratorIds: [ID!]
        excludeAdministratorIds: [ID!]
        actions: [String!]
        excludeActions: [String!]
        occurredAfter: DateTime
        occurredBefore: DateTime
        "Case-insensitive match on the changed fields and their values"
        search: String
    }

    extend type Query {
        changeJournalForEntity(
            entityType: String!
            entityId: ID!
            "Narrows the entity's entries; its entityType is ignored"
            filter: ChangeJournalFilter
            skip: Int
            take: Int
        ): ChangeJournalPage!
        changeJournal(filter: ChangeJournalFilter, skip: Int, take: Int): ChangeJournalPage!
        "Typeahead for the page's user filter: distinct user ids by prefix, counterparty scope 'all' only."
        changeJournalUserSuggestions(prefix: String!, limit: Int): [String!]!
    }
`;
