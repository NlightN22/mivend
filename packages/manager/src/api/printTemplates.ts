import { adminApi } from './client';
import { uploadMultipart } from './contractFiles';
import {
    ApprovePrintTemplateDocument,
    PrintTemplateBodyDocument,
    PrintTemplatesDocument,
    UploadPrintTemplateDocument,
    type PrintTemplatesQuery,
} from './generated/graphql';

export type PrintTemplate = PrintTemplatesQuery['documentTemplates'][number];
export type PrintTemplatePlaceholder = PrintTemplate['placeholders'][number];

export interface PrintTemplateBody {
    html: string;
    bodySha256: string;
}

export async function fetchPrintTemplates(): Promise<PrintTemplate[]> {
    return (await adminApi(PrintTemplatesDocument)).documentTemplates;
}

export async function fetchPrintTemplateBody(kind: string): Promise<PrintTemplateBody> {
    const { documentTemplateBody } = await adminApi(PrintTemplateBodyDocument, { kind });
    return { html: documentTemplateBody.html, bodySha256: documentTemplateBody.bodySha256 };
}

export function uploadPrintTemplate(kind: string, file: File): Promise<void> {
    return uploadMultipart(UploadPrintTemplateDocument, { kind }, file);
}

export async function approvePrintTemplate(kind: string, bodySha256: string): Promise<void> {
    await adminApi(ApprovePrintTemplateDocument, { kind, bodySha256 });
}
