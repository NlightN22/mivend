import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { SiteLanguageService } from '@mivend/plugin-site-language';
import type { RebateDocumentRenderer, RebateDocumentValue } from '@mivend/plugin-rebate';

import { DocumentTemplatePdfService } from './document-template-pdf.service';
import { localizeDates } from './localize-dates';

// Prints the rebate and special-terms forms in the site language, or in ru when that body is not approved.
@Injectable()
export class SiteLanguageRenderer implements RebateDocumentRenderer {
    constructor(
        private readonly pdf: DocumentTemplatePdfService,
        private readonly siteLanguage: SiteLanguageService,
    ) {}

    async renderPdf(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
    ): Promise<Buffer> {
        const language = await this.pdf.printLanguage(
            ctx,
            kind,
            await this.siteLanguage.resolve(ctx),
        );
        return this.pdf.renderPdf(ctx, kind, localizeDates(values, language), language);
    }
}
