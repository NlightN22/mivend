import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { ProformaInvoiceService } from '@mivend/plugin-acquiring';

import { Document } from './entities/document.entity';
import { findPrintForm } from './pdf/print-forms';

// Which print forms a document may be opened as: same visibility as the invoice PDF, plus the form's own status rule.
@Injectable()
export class ProformaPrintFormsService {
    constructor(private proformaInvoiceService: ProformaInvoiceService) {}

    async isAvailable(ctx: RequestContext, document: Document, code: string): Promise<boolean> {
        const form = findPrintForm(code);
        if (!form) return false;
        if (!document.proformaInvoiceId) return form.isAvailable(null);
        const proformaInvoice = await this.proformaInvoiceService.findOne(
            ctx,
            Number(document.proformaInvoiceId),
        );
        return form.isAvailable(proformaInvoice?.status ?? null);
    }
}
