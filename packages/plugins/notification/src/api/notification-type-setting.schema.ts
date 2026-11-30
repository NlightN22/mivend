import { gql } from 'graphql-tag';
import type { DocumentNode } from 'graphql';

export const notificationTypeSettingSchema: DocumentNode = gql`
    "A notification type a plugin registered; the client labels it by code. No date means nothing of this type is sent."
    type NotificationTypeSetting {
        id: ID!
        uuid: String!
        code: String!
        "Calendar day YYYY-MM-DD: sent on that day and after."
        enabledFrom: String
    }

    extend type Query {
        notificationTypeSettings: [NotificationTypeSetting!]!
    }

    extend type Mutation {
        setNotificationTypeEnabledFrom(code: String!, enabledFrom: String): NotificationTypeSetting!
    }
`;
