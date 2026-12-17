import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import type { RebateDocumentRenderer } from '@mivend/plugin-rebate';

import { PdfBrowserService } from '../pdf/pdf-browser.service';
import { DocumentTemplateService } from './document-template.service';
import { renderTemplate, type TemplateValues } from './template-engine';

@Injectable()
export class DocumentTemplatePdfService implements RebateDocumentRenderer {
    constructor(
        private readonly templates: DocumentTemplateService,
        private readonly browser: PdfBrowserService,
    ) {}

    // Refuses a missing or unapproved template and any placeholder without a value, before the browser starts.
    async renderPdf(ctx: RequestContext, kind: string, values: TemplateValues): Promise<Buffer> {
        const html = renderTemplate(kind, await this.templates.approvedBody(ctx, kind), values);
        return this.browser.renderUntrustedPdf(html);
    }
}
