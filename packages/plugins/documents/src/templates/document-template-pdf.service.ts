import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import type { RebateDocumentRenderer } from '@mivend/plugin-rebate';

import { PdfBrowserService } from '../pdf/pdf-browser.service';
import { DocumentTemplateService } from './document-template.service';
import { type TemplateLanguage } from './template-language';
import { renderTemplate, type TemplateValues } from './template-engine';

@Injectable()
export class DocumentTemplatePdfService implements RebateDocumentRenderer {
    constructor(
        private readonly templates: DocumentTemplateService,
        private readonly browser: PdfBrowserService,
    ) {}

    // The language the print will really use, so the values are built for the body that is printed.
    printLanguage(
        ctx: RequestContext,
        kind: string,
        requested: TemplateLanguage,
    ): Promise<TemplateLanguage> {
        return this.templates.printLanguage(ctx, kind, requested);
    }

    // Prints exactly this language (see printLanguage); refuses a missing or unapproved body and any value gap before the browser starts.
    async renderPdf(
        ctx: RequestContext,
        kind: string,
        values: TemplateValues,
        language: TemplateLanguage = 'ru',
    ): Promise<Buffer> {
        const html = renderTemplate(
            kind,
            await this.templates.approvedBody(ctx, kind, language),
            values,
        );
        return this.browser.renderUntrustedPdf(html);
    }
}
