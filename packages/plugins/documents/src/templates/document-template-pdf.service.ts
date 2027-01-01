import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import type { IssuedPdf, IssuedPrintIdentity } from '@mivend/plugin-rebate';

import { PdfBrowserService } from '../pdf/pdf-browser.service';
import { DocumentTemplateService } from './document-template.service';
import { type TemplateLanguage } from './template-language';
import { QR_RESERVE_MM, qrFooterTemplate, qrPayload, sha256Hex } from '../printed/printed-qr';
import { renderTemplate, type TemplateValues } from './template-engine';

@Injectable()
export class DocumentTemplatePdfService {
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
    // Every page carries the QR of the issued document; the record keeps the language and both hashes.
    async renderIssued(
        ctx: RequestContext,
        kind: string,
        values: TemplateValues,
        language: TemplateLanguage,
        identity: IssuedPrintIdentity,
    ): Promise<IssuedPdf> {
        const { html: body, source } = await this.templates.approvedBody(ctx, kind, language);
        const bodySha256 = sha256Hex(body);
        const html = renderTemplate(kind, body, values);
        const pdf = await this.browser.renderUntrustedPdf(html, {
            template: qrFooterTemplate(qrPayload(identity.uuid, identity.number, bodySha256)),
            marginMm: QR_RESERVE_MM,
        });
        return { pdf, language, bodySha256, bodySource: source, contentSha256: sha256Hex(pdf) };
    }
}
