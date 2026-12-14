import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerStructureApiExtensions: DocumentNode = gql`
    "A partner named in a log row; number and name are empty when the reader cannot see the partner."
    type PartnerStructureLogPartner {
        id: ID!
        number: String
        name: String
    }

    "One audited structure operation; reasons are written by the person who did it."
    type PartnerStructureLogEntry {
        id: ID!
        uuid: String!
        "move, split, merge or review-resolve."
        operation: String!
        reason: String!
        actorAdministratorId: ID
        "Calendar day YYYY-MM-DD the change counts from."
        effectiveDate: String!
        partnerIds: [ID!]!
        "The same partners in the same order, with number and name where visible."
        partners: [PartnerStructureLogPartner!]!
        counterpartyIds: [ID!]!
        createdAt: DateTime!
    }

    type PartnerStructureLogList {
        items: [PartnerStructureLogEntry!]!
        totalItems: Int!
    }

    type PartnerCreditInitSample {
        partnerId: ID!
        creditLimitAmount: String
        creditTermDays: Int
    }

    type PartnerCreditInitResult {
        dryRun: Boolean!
        "Partners without both figures that were looked at."
        scanned: Int!
        "Partners given figures (a dry run: that would be given)."
        partnersToSet: Int!
        "Partners left without figures because no contract limit or term is computable."
        leftNull: Int!
        "Partners computed but not written because figures were set meanwhile (real run only)."
        changedMeanwhile: Int!
        batches: Int!
        "True when the call stopped at its batch cap; call again, it only meets partners still without figures."
        hasMore: Boolean!
        sample: [PartnerCreditInitSample!]!
    }

    type PartnerCreditRecomputeChange {
        partnerId: ID!
        previousCreditLimitAmount: String
        previousCreditTermDays: Int
        creditLimitAmount: String
        creditTermDays: Int
    }

    type PartnerCreditRecomputeResult {
        dryRun: Boolean!
        "Partners with initial figures and a non-credit contract that were looked at."
        scanned: Int!
        "Partners whose figures were lowered or emptied (a dry run: would be)."
        changed: Int!
        "Of the changed, partners left without both figures."
        emptied: Int!
        "Partners where today's contracts give a higher figure, which was not raised."
        keptHigher: Int!
        "Partners over the contract ceiling, left as they are."
        tooManyContracts: Int!
        batches: Int!
        hasMore: Boolean!
        "Pass as afterPartnerId to continue when hasMore."
        nextAfterPartnerId: ID
        "The first 200 changes of the call."
        changes: [PartnerCreditRecomputeChange!]!
    }

    extend type Query {
        "History of the structure operations that touched the partner (ManagePartnerStructure)."
        partnerStructureLog(partnerId: ID!, take: Int, skip: Int): PartnerStructureLogList!
    }

    extend type Mutation {
        "Changes count from today. Refused when it would leave the source partner without a counterparty. Returns the target."
        movePartnerCounterparty(counterpartyId: ID!, toPartnerId: ID!, reason: String!): Partner!
        "Moves the listed counterparties to a new partner owned by the same manager. Returns the new partner."
        splitPartner(
            partnerId: ID!
            counterpartyIds: [ID!]!
            newName: String!
            reason: String!
        ): Partner!
        "Moves every counterparty of the source to the target and retires the source; its id then resolves to the target. Returns the target."
        mergePartners(sourcePartnerId: ID!, targetPartnerId: ID!, reason: String!): Partner!
        resolvePartnerReview(partnerId: ID!, reason: String!): Partner!
        "One-time system fill of the partner credit figures: limit = sum of the limits of the active contracts (not controlled individually) of the open counterparties, term = the largest term of their main contracts. Only partners with both figures empty are written; nothing computable stays empty. At most 50 batches of 200 partners per call, one log row per batch (ManagePartnerStructure, whole-company scope)."
        initPartnerCredit(dryRun: Boolean!): PartnerCreditInitResult!
        "Run by a person: recomputes the initial credit figures of partners holding a non-credit contract, unless an approved credit change followed. Figures are only lowered or emptied. At most 50 batches of 200 partners per call (ManagePartnerStructure, whole-company scope)."
        recomputePartnerCredit(dryRun: Boolean!, afterPartnerId: ID): PartnerCreditRecomputeResult!
    }
`;
