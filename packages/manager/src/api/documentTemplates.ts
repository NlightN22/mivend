import { adminApi } from './client';
import {
    DocumentTemplateOptionsDocument,
    type DocumentTemplateOptionsQuery,
} from './generated/graphql';

export type DocumentTemplateKind = 'special-terms' | 'marketing-activity';
export type DocumentTemplateOptions = DocumentTemplateOptionsQuery['documentTemplateOptions'];
export type DocumentTemplate = DocumentTemplateOptions['templates'][number];

export async function fetchDocumentTemplates(
    documentKind: DocumentTemplateKind,
): Promise<DocumentTemplateOptions> {
    return (await adminApi(DocumentTemplateOptionsDocument, { documentKind }))
        .documentTemplateOptions;
}
