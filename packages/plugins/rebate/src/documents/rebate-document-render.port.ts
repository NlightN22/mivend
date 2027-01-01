import type { RequestContext } from '@vendure/core';

export const REBATE_AGREEMENT_SUPPLEMENT_KIND = 'rebate-agreement-supplement';
export const REBATE_AGREEMENT_ANNEX_KIND = 'rebate-agreement-annex';
export const REBATE_ACCRUAL_REPORT_KIND = 'rebate-accrual-report';

export const SPECIAL_TERMS_COMMITMENT_FORM_KIND = 'special-terms-commitment-form';
// The fill-in values of that form, shared by the print (price-entry) and the template kind (documents).
export const SPECIAL_TERMS_FORM_CODES = [
    'documentNumber',
    'issueDate',
    'organizationLegalName',
    'organizationTaxId',
    'organizationAddress',
    'partnerName',
    'partnerTaxId',
    'counterpartiesText',
    'termsTitle',
    'periodFrom',
    'periodTo',
    'goodsTextRu',
    'goodsTextEn',
    'benefitTextRu',
    'benefitTextEn',
    'contractNumber',
    'commitmentNumber',
    'commitmentGoalTextRu',
    'commitmentGoalTextEn',
    'consequenceTextRu',
    'consequenceTextEn',
] as const;

export type RebateDocumentValue = string | { rows: string[][] } | null | undefined;

// The identity a print is issued under; it goes into the QR of every page.
export interface IssuedPrintIdentity {
    uuid: string;
    number: string;
}

// The PDF and what the issued-document record keeps about it.
export interface IssuedPdf {
    pdf: Buffer;
    language: string;
    bodySha256: string;
    // Whether the body was the product's default or an approved upload.
    bodySource: 'default' | 'uploaded';
    contentSha256: string;
}

export interface RebateDocumentRenderer {
    renderIssued(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
        identity: IssuedPrintIdentity,
    ): Promise<IssuedPdf>;
}

// The documents plugin registers itself here (it sits above rebate in the plugin graph); without one a print is refused.
export class RebateDocumentRenderPort {
    private renderer: RebateDocumentRenderer | null = null;

    register(renderer: RebateDocumentRenderer): void {
        this.renderer = renderer;
    }

    renderIssued(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
        identity: IssuedPrintIdentity,
    ): Promise<IssuedPdf> {
        if (!this.renderer) throw new Error('No document renderer is registered');
        return this.renderer.renderIssued(ctx, kind, values, identity);
    }
}
