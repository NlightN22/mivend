import type { RequestContext } from '@vendure/core';

export const REBATE_AGREEMENT_SUPPLEMENT_KIND = 'rebate-agreement-supplement';
export const REBATE_AGREEMENT_ANNEX_KIND = 'rebate-agreement-annex';
export const REBATE_ACCRUAL_REPORT_KIND = 'rebate-accrual-report';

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
