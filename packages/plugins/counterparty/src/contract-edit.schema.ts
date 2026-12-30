import gql from 'graphql-tag';

export const contractEditSchema = gql`
    type Contract {
        id: ID!
        uuid: String!
        number: String!
        version: Int!
        erpId: String
        awaitingErp: Boolean!
        counterpartyId: ID!
        name: String
        organizationId: String!
        priceTypeId: String!
        currency: String
        contractKind: String!
        contractType: String!
        paymentKind: String
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean!
        contractDate: String
        settlementMode: String
        validFrom: String
        validTo: String
        status: String!
        creditLimit: String
        effectiveCreditLimit: String
        debtDaysLimit: Int
        controlledIndividually: Boolean
        isCustomerContract: Boolean
        autoRenewal: Boolean!
        renewalNoticeDays: Int
        signerName: String
        "Authority basis of the signer (charter, power of attorney, ...)"
        signerBasis: String
        "paper or portal"
        signingChannel: String
        signedOn: String
        templateVersion: String
        terminationReason: String
        terminatedOn: String
        "Percent, up to two decimals"
        vatRatePercent: String
        deliveryTerms: String
        noticeEmail: String
    }

    input CreateContractInput {
        counterpartyId: ID!
        name: String!
        organizationId: String!
        contractDate: String!
        validFrom: String!
        validTo: String!
        priceTypeId: String!
        paymentKind: String!
        contractType: String!
        contractKind: String!
        settlementMode: String!
        currency: String!
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean
    }

    input UpdateContractInput {
        id: ID!
        expectedVersion: Int
        counterpartyId: ID
        name: String
        organizationId: String
        contractDate: String
        validFrom: String
        validTo: String
        priceTypeId: String
        paymentKind: String
        contractKind: String
        settlementMode: String
        currency: String
        paymentDelayDays: Int
        brandManufacturerId: String
        isActive: Boolean
        autoRenewal: Boolean
        "Notice period in days to refuse the automatic renewal; required with it, cleared without"
        renewalNoticeDays: Int
        signerName: String
        "Authority basis of the signer (charter, power of attorney, ...)"
        signerBasis: String
        "paper or portal"
        signingChannel: String
        signedOn: String
        templateVersion: String
        terminationReason: String
        terminatedOn: String
        "Percent, up to two decimals"
        vatRatePercent: String
        deliveryTerms: String
        noticeEmail: String
        "Required when any term changes; stored on the amendment"
        reason: String
    }

    extend type Query {
        contracts(counterpartyId: ID!): [Contract!]!
        contract(id: ID!): Contract
        "Contract type values configured as outside the credit figures"
        nonCreditContractTypes: [String!]!
        "Price type a new contract of the counterparty starts with: the partner's, else the counterparty's own"
        contractDefaultPriceType(counterpartyId: ID!): String
    }

    extend type Mutation {
        setCounterpartyEdoId(counterpartyId: ID!, edoId: String): Counterparty!
        createContract(input: CreateContractInput!): Contract!
        updateContract(input: UpdateContractInput!): Contract!
    }
`;
