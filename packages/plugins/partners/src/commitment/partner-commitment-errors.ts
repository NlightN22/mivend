import { GraphQLError } from 'graphql';

// Stable codes of the refusals the portal explains to the person.
export const PARTNER_COMMITMENT_ERRORS = {
    notFound: ['PARTNER_COMMITMENT_NOT_FOUND', 'Partner commitment not found'],
    changed: [
        'PARTNER_COMMITMENT_CHANGED',
        'The partner commitment was changed by someone else, reload it',
    ],
    cancelled: ['PARTNER_COMMITMENT_CANCELLED', 'The partner commitment is cancelled'],
    notDraft: ['PARTNER_COMMITMENT_NOT_DRAFT', 'Only a draft can be put into effect'],
    onlyTarget: [
        'PARTNER_COMMITMENT_ONLY_TARGET',
        'In effect, only the target and the distribution can change',
    ],
    under: ['PARTNER_COMMITMENT_UNDER_DISTRIBUTED', 'The parts add up to less than the commitment'],
    partial: [
        'PARTNER_COMMITMENT_PARTIAL_ACCESS',
        'You cannot see and edit all counterparties of this partner',
    ],
    tooMany: ['PARTNER_COMMITMENT_TOO_MANY', 'Too many commitments or parts'],
    duplicate: ['PARTNER_COMMITMENT_DUPLICATE_PART', 'The same part is listed twice'],
    notLinked: [
        'PARTNER_COMMITMENT_NOT_LINKED',
        'The counterparty does not belong to this partner',
    ],
    wrongContract: [
        'PARTNER_COMMITMENT_WRONG_CONTRACT',
        'The contract is not a live contract of this counterparty',
    ],
    currency: [
        'PARTNER_COMMITMENT_CURRENCY',
        'The currency is missing or differs from the contract currency',
    ],
    wider: [
        'PARTNER_COMMITMENT_WIDER_SCOPE',
        'A part may not cover more products than the level above',
    ],
    period: [
        'PARTNER_COMMITMENT_PART_PERIOD',
        'The part period must lie inside the commitment period',
    ],
} as const;

export class PartnerCommitmentError extends GraphQLError {
    constructor(reason: keyof typeof PARTNER_COMMITMENT_ERRORS) {
        const [code, message] = PARTNER_COMMITMENT_ERRORS[reason];
        super(message, { extensions: { code } });
    }
}
