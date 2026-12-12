import { Controller, Get, NotFoundException, Param, Query, Res } from '@nestjs/common';
import {
    ApiOperation,
    ApiParam,
    ApiProduces,
    ApiQuery,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Allow, Ctx, Logger, Permission, RequestContext } from '@vendure/core';

import { loggerCtx } from './constants';

import { DocumentPdfAccessService } from './document-pdf-access.service';
import { ProformaPrintFormsService } from './proforma-print-forms.service';
import { DocumentPdfStorageService } from './pdf/document-pdf-storage.service';
import { PdfGeneratorService } from './pdf/pdf-generator.service';
import { findPrintForm } from './pdf/print-forms';

@ApiTags('Documents')
@Controller('document-pdf')
export class DocumentPdfController {
    constructor(
        private access: DocumentPdfAccessService,
        private storage: DocumentPdfStorageService,
        private generator: PdfGeneratorService,
        private printForms: ProformaPrintFormsService,
    ) {}

    // Public at the guard: every refusal (guest, hidden, missing) must be the same 404.
    @Get(':uuid')
    @Allow(Permission.Public)
    @ApiOperation({
        summary: 'Open or download the PDF of a generated document visible to the caller',
    })
    @ApiParam({ name: 'uuid', example: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f' })
    @ApiQuery({
        name: 'download',
        required: false,
        description: '1 forces a file download (attachment); otherwise the PDF opens inline.',
    })
    @ApiQuery({
        name: 'form',
        required: false,
        description:
            'Print form code (invoice by default); a form not available for the document is a 404.',
    })
    @ApiProduces('application/pdf')
    @ApiResponse({ status: 200, description: 'The PDF file.' })
    @ApiResponse({ status: 404, description: 'No such document visible to the caller.' })
    async download(
        @Ctx() ctx: RequestContext,
        @Param('uuid') uuid: string,
        @Query('download') download: string | undefined,
        @Query('form') formCode: string | undefined,
        @Res() res: Response,
    ): Promise<void> {
        const document = await this.access.findDownloadable(ctx, uuid);
        const form = findPrintForm(formCode ?? 'invoice');
        if (!document || !form) throw new NotFoundException();
        if (
            form.code !== 'invoice' &&
            !(await this.printForms.isAvailable(ctx, document, form.code))
        ) {
            throw new NotFoundException();
        }
        let pdf = await this.storage.read(document.uuid, form.code);
        // Files predating private storage or the form are rendered on first download.
        if (!pdf) {
            try {
                if (form.code === 'invoice') await this.generator.generateNow(document.id);
                else await this.generator.generateForm(document.id, form.code);
                pdf = await this.storage.read(document.uuid, form.code);
            } catch (e) {
                Logger.error(
                    `Lazy PDF render of document ${document.id} failed: ${String(e)}`,
                    loggerCtx,
                );
            }
        }
        if (!pdf) throw new NotFoundException();
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `${download === '1' ? 'attachment' : 'inline'}; filename="${encodeURIComponent(document.number)}${form.storageSuffix}.pdf"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
        });
        res.send(pdf);
    }
}
