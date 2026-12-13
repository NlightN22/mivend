import { adminApi } from './client';
import {
    PartnerCreditChangePreviewDocument,
    PartnerCreditChangeRequestsDocument,
    RequestPartnerCreditChangeDocument,
    type PartnerCreditChangeFieldsFragment,
    type PartnerCreditChangeInput,
    type PartnerCreditChangePreviewQuery,
} from './generated/graphql';

export type PartnerCreditRequestView = PartnerCreditChangeFieldsFragment;
export type PartnerCreditPreviewView =
    PartnerCreditChangePreviewQuery['partnerCreditChangePreview'];

export async function fetchPartnerCreditRequests(
    partnerId: string,
): Promise<PartnerCreditRequestView[]> {
    return (await adminApi(PartnerCreditChangeRequestsDocument, { partnerId }))
        .partnerCreditChangeRequests;
}

export async function previewPartnerCreditChange(
    input: PartnerCreditChangeInput,
): Promise<PartnerCreditPreviewView> {
    return (await adminApi(PartnerCreditChangePreviewDocument, { input }))
        .partnerCreditChangePreview;
}

export async function requestPartnerCreditChange(
    input: PartnerCreditChangeInput,
): Promise<PartnerCreditRequestView> {
    return (await adminApi(RequestPartnerCreditChangeDocument, { input }))
        .requestPartnerCreditChange;
}
