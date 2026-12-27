import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerStructureApiExtensions: DocumentNode = gql`
    "A partner named in a log row; number and name are empty when the reader cannot see the partner."
    type PartnerStructureLogPartner {
        id: ID!
        number: String
        name: String
    }

    "Figures of a credit or manager change; fields not touched by the operation are null."
    type PartnerStructureLogDetails {
        creditLimitFrom: String
        creditLimitTo: String
        creditTermDaysFrom: Int
        creditTermDaysTo: Int
        "Administrator who owned the partner before, or empty for the territory owner."
        ownerFromAdministratorId: ID
        ownerToAdministratorId: ID
    }

    "One audited structure operation; reasons are written by the person who did it."
    type PartnerStructureLogEntry {
        id: ID!
        uuid: String!
        "move, split, merge, review-resolve, populate, credit-init, credit-change, owner-change, price-type-change, close-inactive and others."
        operation: String!
        reason: String!
        actorAdministratorId: ID
        "Calendar day YYYY-MM-DD the change counts from."
        effectiveDate: String!
        partnerIds: [ID!]!
        "The same partners in the same order, with number and name where visible."
        partners: [PartnerStructureLogPartner!]!
        counterpartyIds: [ID!]!
        details: PartnerStructureLogDetails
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

    type InactiveLinkSample {
        counterpartyId: ID!
        partnerId: ID!
    }

    type CloseInactiveLinksResult {
        dryRun: Boolean!
        "Open links of inactive counterparties looked at."
        scanned: Int!
        "Links closed today (a dry run: 0)."
        closed: Int!
        "Links already closed or moved by someone else, or whose counterparty became active again."
        changedMeanwhile: Int!
        partners: Int!
        "Of those partners, how many are left without an active counterparty."
        partnersWithoutActiveCounterparty: Int!
        batches: Int!
        hasMore: Boolean!
        "Pass as afterCounterpartyId to continue when hasMore."
        nextAfterCounterpartyId: ID
        "The first 5 links of the call."
        sample: [InactiveLinkSample!]!
    }

    enum EmptyPartnerDecision {
        deactivated
        task
        "Nothing to do: the partner has an open counterparty link again."
        hasLink
        "Not decided: no responsible manager, retired or inactive partner, or the approvals service is not connected."
        skipped
    }

    type EmptyPartnerRow {
        partnerId: ID!
        number: String!
        decision: EmptyPartnerDecision!
        "What hangs on the partner (decision task) or why it was skipped."
        detail: String
    }

    type SweepEmptyPartnersResult {
        dryRun: Boolean!
        scanned: Int!
        deactivated: Int!
        tasks: Int!
        hasLink: Int!
        skipped: Int!
        batches: Int!
        hasMore: Boolean!
        "Pass as afterPartnerId to continue when hasMore."
        nextAfterPartnerId: ID
        partners: [EmptyPartnerRow!]!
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
        "One-time fill of the rule that ends a counterparty's partner link when the ERP marks it inactive: closes the open links of already inactive counterparties as of today, through the same writer, one log row each. Partners, commitments and agreements stay. At most 50 batches of 200 links per call, dryRun first (ManagePartnerStructure, whole-company scope)."
        closeInactiveCounterpartyLinks(
            dryRun: Boolean!
            afterCounterpartyId: ID
        ): CloseInactiveLinksResult!
        "One-time pass over active partners without an open counterparty link: one with nothing hanging on it is deactivated, one with something hanging gets a task for its responsible manager's head, with the decision per partner. dryRun first. At most 50 batches of 200 partners per call (ManagePartnerStructure, whole-company scope)."
        sweepEmptyPartners(dryRun: Boolean!, afterPartnerId: ID): SweepEmptyPartnersResult!
    }
`;
