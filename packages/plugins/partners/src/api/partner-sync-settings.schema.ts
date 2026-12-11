import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerSyncSettingsApiExtensions: DocumentNode = gql`
    "The counterparty group the continuous partner creation watches, with all its subgroups."
    type PartnerSyncGroup {
        erpId: String!
        name: String!
        "Names of the ancestor groups, root first, joined by a separator; empty for a root group."
        path: String!
    }

    "The latest run that created, joined or flagged something."
    type PartnerSyncRun {
        at: DateTime!
        "Counterparties linked to a created or joined partner."
        written: Int!
        "Partners of the run still waiting for review because of conflicting counterparties."
        flagged: Int!
    }

    type PartnerSyncSettings {
        "Null while the creation is off."
        group: PartnerSyncGroup
        intervalMinutes: Int!
        enabled: Boolean!
        lastRun: PartnerSyncRun
    }

    extend type Query {
        "Needs ManagePartnerStructure."
        partnerSyncSettings: PartnerSyncSettings!
    }

    extend type Mutation {
        "A null group turns the creation off; a null interval keeps the stored one (5 to 1440 minutes). Needs ManagePartnerStructure."
        setPartnerSyncSettings(groupErpId: String, intervalMinutes: Int): PartnerSyncSettings!
    }
`;
