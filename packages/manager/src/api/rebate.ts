import { adminApi } from './client';
import {
    EndRebateAgreementDocument,
    RebateTemplatesDocument,
    ResumeRebateAgreementDocument,
    SaveRebateAgreementDraftDocument,
    SubmitRebateAgreementDocument,
    SuspendRebateAgreementDocument,
    type SaveRebateAgreementDraftInput,
    PublishRebateAgreementDocument,
    RebateAgreementByUuidDocument,
    RebateCounterpartyCommitmentsDocument,
    RebateSettlementCardDocument,
    RebateSettlementLinesDocument,
    RebateProgressDocument,
    RebateSettlementsDocument,
    type RebateAgreementByUuidQuery,
    type RebateCounterpartyCommitmentsQuery,
    type RebateSettlementCardQuery,
    type RebateSettlementLinesQuery,
    type RebateProgressQuery,
    type RebateSettlementsQuery,
    type RebateTemplatesQuery,
} from './generated/graphql';

export type RebateAgreement = NonNullable<RebateAgreementByUuidQuery['rebateAgreement']>;
export type RebateProgress = NonNullable<RebateProgressQuery['rebateProgress']>;
export type RebateSettlement = RebateSettlementsQuery['rebateSettlements'][number];

export type RebateSettlementCard = NonNullable<RebateSettlementCardQuery['rebateSettlement']>;
export type RebateCommitment =
    RebateCounterpartyCommitmentsQuery['counterpartyCommitments']['items'][number];

export type RebateTemplate = RebateTemplatesQuery['rebateTemplates'][number];

export const REBATE_SETTLEMENT_TAKE = 12;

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
    const found = /rebate\.([A-Z_]+)(?::([A-Z0-9_,]+))?/.exec(message);
    return found ? { code: found[1], issues: found[2] ? found[2].split(',') : [] } : null;
}

export async function fetchRebateAgreement(uuid: string): Promise<RebateAgreement | null> {
    return (await adminApi(RebateAgreementByUuidDocument, { uuid })).rebateAgreement;
}

export async function publishRebate(uuid: string, published: boolean): Promise<void> {
    await adminApi(PublishRebateAgreementDocument, { uuid, published });
}

export type RebateSettlementLinePage = RebateSettlementLinesQuery['rebateSettlementLines'];
export type RebateSettlementLine = RebateSettlementLinePage['items'][number];

export async function fetchRebateSettlementLines(
    uuid: string,
    take: number,
    skip: number,
): Promise<RebateSettlementLinePage> {
    return (await adminApi(RebateSettlementLinesDocument, { uuid, take, skip }))
        .rebateSettlementLines;
}

export async function fetchRebateSettlementCard(
    uuid: string,
): Promise<RebateSettlementCard | null> {
    return (await adminApi(RebateSettlementCardDocument, { uuid })).rebateSettlement;
}

export async function fetchCounterpartyCommitments(
    counterpartyId: string,
): Promise<RebateCommitment[]> {
    const data = await adminApi(RebateCounterpartyCommitmentsDocument, { counterpartyId });
    return data.counterpartyCommitments.items.filter(c => c.isActive);
}
