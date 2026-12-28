import { adminApi } from './client';
import {
    PrintBlankSpecialTermsFormDocument,
    PrintSpecialTermsFormDocument,
    SpecialTermsFormsDocument,
    type SpecialTermsFormFieldsFragment,
} from './generated/graphql';

export type SpecialTermsFormView = SpecialTermsFormFieldsFragment;

export async function fetchSpecialTermsForms(entryId: string): Promise<SpecialTermsFormView[]> {
    return (await adminApi(SpecialTermsFormsDocument, { entryId })).specialTermsForms;
}

export async function printSpecialTermsForm(entryId: string): Promise<SpecialTermsFormView> {
    return (await adminApi(PrintSpecialTermsFormDocument, { entryId })).printSpecialTermsForm;
}

export async function printBlankSpecialTermsForm(): Promise<SpecialTermsFormView> {
    return (await adminApi(PrintBlankSpecialTermsFormDocument, {})).printBlankSpecialTermsForm;
}
