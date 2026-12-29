import { adminApi } from './client';
import { uploadMultipart } from './contractFiles';
import {
    SpecialTermsSignedPaperDocument,
    UploadRebateSignedDocumentDocument,
    type SpecialTermsSignedPaperQuery,
} from './generated/graphql';

export type SignedPaper = NonNullable<SpecialTermsSignedPaperQuery['specialTermsSignedPaper']>;

export const SPECIAL_TERMS_SUBJECT = 'special-terms';

export async function fetchSignedPaper(entryId: string): Promise<SignedPaper | null> {
    return (await adminApi(SpecialTermsSignedPaperDocument, { entryId })).specialTermsSignedPaper;
}

export function uploadSignedPaper(paper: SignedPaper, kind: string, file: File): Promise<void> {
    return uploadMultipart(
        UploadRebateSignedDocumentDocument,
        {
            contractId: paper.contractId,
            kind,
            subjectType: SPECIAL_TERMS_SUBJECT,
            subjectUuid: paper.subjectUuid,
        },
        file,
    );
}
