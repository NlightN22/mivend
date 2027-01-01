import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const equipmentAnnexSchema: DocumentNode = gql`
    input IssueEquipmentAnnexInput {
        contractId: ID!
        "Free text list of the equipment, up to 4000 characters."
        equipmentDescription: String!
        language: String
    }

    type EquipmentAnnexResidual {
        annexUuid: String!
        currency: String
        "The unrepaid part at the end of the term; null before the term ended or when nothing is left."
        shortfallMinor: String
        brandManufacturerId: String
        writeOffPercent: String
    }

    extend type Query {
        equipmentAnnexResidual(annexUuid: String!): EquipmentAnnexResidual!
    }

    extend type Mutation {
        "Issues an equipment annex of the contract from its equipment terms."
        issueEquipmentAnnex(input: IssueEquipmentAnnexInput!): ContractDocument!
    }
`;
