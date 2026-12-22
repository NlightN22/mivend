import { linksField, partnerUrlFor, type RequestLink } from '../request-links';
import { reviewIdempotencyKey } from '../plan-review/plan-review-body';

export const PARTNER_FOLLOWUP_KIND = 'partner.followup';
const MAX_COMMENT = 2000;
const clip = (text: string, max: number): string => text.trim().slice(0, max);

export const partnerFollowupLockKey = (recordUuid: string): string =>
    `partner-followup:${recordUuid}`;
export const followupIdempotencyKey = reviewIdempotencyKey;

// Business names Work shows to the assignee; the portal translates the same codes by itself.
export const PARTNER_STATE_TITLES: Readonly<Record<string, string>> = {
    new: 'Новый',
    active: 'Активный',
    declining: 'Снижается',
    fading: 'Угасает',
    lost: 'Потерян',
    recovered: 'Вернулся',
};

export interface PartnerFollowupFacts {
    recordUuid: string;
    partnerId: number;
    partnerUuid: string;
    partnerNumber: string;
    partnerName: string;
    state: string;
    previousState: string | null;
    reasonCode: string;
    reasonTitle: string;
    comment: string | null;
    actionText: string | null;
    dueDate: string;
    ownerErpId: string | null;
}

export interface PartnerFollowupBody {
    source: string;
    kind: typeof PARTNER_FOLLOWUP_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    links?: RequestLink[];
    partnerFollowup?: Record<string, unknown>;
    closed?: true;
}

const coded = (code: string, title: string): { code: string; title: string } => ({
    code: clip(code, 64),
    title: clip(title, 200) || clip(code, 64),
});

const commentOf = (facts: PartnerFollowupFacts): string | undefined => {
    const text = [facts.actionText, facts.comment]
        .map(part => part?.trim())
        .filter(Boolean)
        .join('\n');
    return text ? clip(text, MAX_COMMENT) : undefined;
};

export function buildPartnerFollowupBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    managerPublicUrl?: string;
    facts: PartnerFollowupFacts;
}): PartnerFollowupBody | null {
    const { facts } = input;
    if (!facts.ownerErpId) return null;
    const comment = commentOf(facts);
    return {
        source: input.sourceId,
        kind: PARTNER_FOLLOWUP_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: facts.ownerErpId },
        ...linksField([['partner', partnerUrlFor(input.managerPublicUrl, facts.partnerId)]]),
        partnerFollowup: {
            partner: {
                id: facts.partnerUuid,
                number: clip(facts.partnerNumber, 64),
                name: clip(facts.partnerName, 200) || facts.partnerNumber,
            },
            state: coded(facts.state, PARTNER_STATE_TITLES[facts.state] ?? facts.state),
            ...(facts.previousState && {
                previousState: coded(
                    facts.previousState,
                    PARTNER_STATE_TITLES[facts.previousState] ?? facts.previousState,
                ),
            }),
            reason: coded(facts.reasonCode, facts.reasonTitle),
            ...(comment && { comment }),
            dueDate: facts.dueDate,
        },
    };
}

export function buildPartnerFollowupCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
}): PartnerFollowupBody {
    return {
        source: input.sourceId,
        kind: PARTNER_FOLLOWUP_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        closed: true,
    };
}
