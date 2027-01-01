import { reviewIdempotencyKey } from '../plan-review/plan-review-body';
import { linksField, httpsLink, type RequestLink } from '../request-links';

export const SIGNED_COPY_NOTICE_KIND = 'contract.signed-copy-block-soon';
export const SIGNED_COPY_NOTICE_DAYS = 14;

export const signedCopyNoticeKey = (ownerErpId: string, blockFrom: string): string =>
    `${ownerErpId}:${blockFrom}`;
export const signedCopyNoticeLockKey = (businessKey: string): string =>
    `signed-copy-notice:${businessKey}`;
export const noticeIdempotencyKey = reviewIdempotencyKey;

// The contracts register filtered to the contracts without a confirmed scan (column `scanConfirmed`, operator isFalse).
export const unconfirmedRegisterUrl = (base: string | undefined): string | undefined =>
    httpsLink(base, `/contracts?filters=${encodeURIComponent('scanConfirmed:isFalse:')}`);

export interface SignedCopyNoticeBody {
    source: string;
    kind: typeof SIGNED_COPY_NOTICE_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    links?: RequestLink[];
    signedCopyNotice?: { blockFrom: string; contractCount: number };
    closed?: true;
}

export function buildSignedCopyNoticeBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
    blockFrom: string;
    contractCount: number;
    managerPublicUrl?: string;
}): SignedCopyNoticeBody {
    return {
        source: input.sourceId,
        kind: SIGNED_COPY_NOTICE_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        ...linksField([['contract-register', unconfirmedRegisterUrl(input.managerPublicUrl)]]),
        signedCopyNotice: { blockFrom: input.blockFrom, contractCount: input.contractCount },
    };
}

export function buildSignedCopyNoticeCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
}): SignedCopyNoticeBody {
    return {
        source: input.sourceId,
        kind: SIGNED_COPY_NOTICE_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        closed: true,
    };
}
