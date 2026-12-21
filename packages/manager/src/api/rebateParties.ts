import { adminApi } from './client';
import {
    PublishRebateParticipationDocument,
    PublishRebateProgramDocument,
    SetRebateAgreementRecipientDocument,
    RequestRebateRecipientChangeDocument,
    SetRebateParticipationRecipientDocument,
    type RebateRecipientFieldsFragment,
} from './generated/graphql';

export type RebateRecipient = RebateRecipientFieldsFragment;

export async function setAgreementRecipient(
    uuid: string,
    counterpartyId: string,
): Promise<RebateRecipient | null> {
    const data = await adminApi(SetRebateAgreementRecipientDocument, { uuid, counterpartyId });
    return data.setRebateAgreementRecipient.recipient;
}

export async function setParticipationRecipient(
    programUuid: string,
    partnerUuid: string,
    counterpartyId: string,
): Promise<RebateRecipient | null> {
    const data = await adminApi(SetRebateParticipationRecipientDocument, {
        programUuid,
        partnerUuid,
        counterpartyId,
    });
    return data.setRebateParticipationRecipient.recipient;
}

export async function publishProgram(uuid: string, published: boolean): Promise<boolean> {
    const data = await adminApi(PublishRebateProgramDocument, { uuid, published });
    return data.publishRebateProgram.publishedToClient;
}

export async function publishParticipation(
    programUuid: string,
    partnerUuid: string,
    published: boolean,
): Promise<boolean> {
    const data = await adminApi(PublishRebateParticipationDocument, {
        programUuid,
        partnerUuid,
        published,
    });
    return data.publishRebateParticipation.publishedToClient;
}

export async function requestRecipientChange(uuid: string, counterpartyId: string): Promise<void> {
    await adminApi(RequestRebateRecipientChangeDocument, { uuid, counterpartyId });
}
