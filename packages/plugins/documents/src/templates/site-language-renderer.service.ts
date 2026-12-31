import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { SiteLanguageService } from '@mivend/plugin-site-language';
import type {
    IssuedPdf,
    IssuedPrintIdentity,
    RebateDocumentRenderer,
    RebateDocumentValue,
} from '@mivend/plugin-rebate';

import { DocumentTemplatePdfService } from './document-template-pdf.service';
import { localizeDates } from './localize-dates';

// Prints the rebate and special-terms forms in the site language, or in ru when that body is not approved.
@Injectable()
export class SiteLanguageRenderer implements RebateDocumentRenderer {
    constructor(
        private readonly pdf: DocumentTemplatePdfService,
        private readonly siteLanguage: SiteLanguageService,
    ) {}

    async renderIssued(
        ctx: RequestContext,
        kind: string,
        values: Record<string, RebateDocumentValue>,
        identity: IssuedPrintIdentity,
    ): Promise<IssuedPdf> {
        const language = await this.pdf.printLanguage(
            ctx,
            kind,
            await this.siteLanguage.resolve(ctx),
        );
        return this.pdf.renderIssued(
            ctx,
            kind,
            localizeDates(values, language),
            language,
            identity,
        );
    }
}
