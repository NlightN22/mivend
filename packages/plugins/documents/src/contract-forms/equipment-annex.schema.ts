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

    input CarryOverAnnexInput {
        equipmentDescription: String!
        brandManufacturerId: String!
        writeOffPercent: String!
        "yyyy-mm-dd"
        termFrom: String!
        termTo: String!
    }

    input IssueEquipmentSettlementInput {
        annexUuid: String!
        "write_off, carry_over or return."
        outcome: String!
        language: String
        "Required for return: the returned equipment, free text."
        returnedEquipment: String
        "Required for carry_over: the next annex, whose value is the unrepaid part."
        carryOver: CarryOverAnnexInput
    }

    extend type Query {
        equipmentAnnexResidual(annexUuid: String!): EquipmentAnnexResidual!
    }

    extend type Mutation {
        "Issues an equipment annex of the contract from its equipment terms."
        issueEquipmentAnnex(input: IssueEquipmentAnnexInput!): ContractDocument!

        "Issues the settlement act of an annex after its term: one act per annex, with the chosen outcome; carry_over also issues the next annex. Refused when the annex is settled or has no unrepaid part."
        issueEquipmentSettlementAct(input: IssueEquipmentSettlementInput!): ContractDocument!
    }
`;
