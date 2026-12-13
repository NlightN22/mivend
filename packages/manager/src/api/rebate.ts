import { adminApi } from './client';
import {
    EndRebateAgreementDocument,
    RebateAgreementsOfPartnerDocument,
    RebateTemplatesDocument,
    ResumeRebateAgreementDocument,
    SaveRebateAgreementDraftDocument,
    SubmitRebateAgreementDocument,
    SuspendRebateAgreementDocument,
    type SaveRebateAgreementDraftInput,
    RebateProgressDocument,
    RebateSettlementsDocument,
    type RebateAgreementsOfPartnerQuery,
    type RebateProgressQuery,
    type RebateSettlementsQuery,
    type RebateTemplatesQuery,
} from './generated/graphql';

export type RebateAgreement = RebateAgreementsOfPartnerQuery['rebateAgreementsOfPartner'][number];
export type RebateProgress = NonNullable<RebateProgressQuery['rebateProgress']>;
export type RebateSettlement = RebateSettlementsQuery['rebateSettlements'][number];

export type RebateTemplate = RebateTemplatesQuery['rebateTemplates'][number];

export const REBATE_AGREEMENT_TAKE = 20;
export const REBATE_SETTLEMENT_TAKE = 12;

export async function fetchRebateAgreements(partnerUuid: string): Promise<RebateAgreement[]> {
    const data = await adminApi(RebateAgreementsOfPartnerDocument, {
        partnerUuid,
        take: REBATE_AGREEMENT_TAKE,
    });
    return data.rebateAgreementsOfPartner;
}

export async function fetchRebateProgress(agreementUuid: string): Promise<RebateProgress | null> {
    return (await adminApi(RebateProgressDocument, { agreementUuid })).rebateProgress;
}

export async function fetchRebateSettlements(agreementUuid: string): Promise<RebateSettlement[]> {
    const data = await adminApi(RebateSettlementsDocument, {
        agreementUuid,
        take: REBATE_SETTLEMENT_TAKE,
    });
    return data.rebateSettlements;
}

export async function fetchRebateTemplates(): Promise<RebateTemplate[]> {
    return (await adminApi(RebateTemplatesDocument)).rebateTemplates;
}

export async function saveRebateDraft(
    input: SaveRebateAgreementDraftInput,
): Promise<RebateAgreement> {
    return (await adminApi(SaveRebateAgreementDraftDocument, { input })).saveRebateAgreementDraft;
}

export type RebateTransition = 'submit' | 'suspend' | 'resume' | 'end';

export async function transitionRebate(uuid: string, kind: RebateTransition): Promise<void> {
    if (kind === 'submit') await adminApi(SubmitRebateAgreementDocument, { uuid });
    else if (kind === 'suspend') await adminApi(SuspendRebateAgreementDocument, { uuid });
    else if (kind === 'resume') await adminApi(ResumeRebateAgreementDocument, { uuid });
    else await adminApi(EndRebateAgreementDocument, { uuid });
}

// The server answers `rebate.<CODE>[:<ISSUE>,<ISSUE>]`; the screen translates the code and the issues.
export function rebateErrorParts(error: unknown): { code: string; issues: string[] } | null {
    const message = error instanceof Error ? error.message : '';
    const found = /rebate\.([A-Z_]+)(?::([A-Z_,]+))?/.exec(message);
    return found ? { code: found[1], issues: found[2] ? found[2].split(',') : [] } : null;
}
