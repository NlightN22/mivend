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

export interface RebateDocumentRenderer {
    renderPdf(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
    ): Promise<Buffer>;
}

// The documents plugin registers itself here (it sits above rebate in the plugin graph); without one a print is refused.
export class RebateDocumentRenderPort {
    private renderer: RebateDocumentRenderer | null = null;

    register(renderer: RebateDocumentRenderer): void {
        this.renderer = renderer;
    }

    renderPdf(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
    ): Promise<Buffer> {
        if (!this.renderer) throw new Error('No document renderer is registered');
        return this.renderer.renderPdf(ctx, kind, values);
    }
}
