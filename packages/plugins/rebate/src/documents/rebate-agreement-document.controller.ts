import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import { RebateAgreementDocumentService } from './rebate-agreement-document.service';

interface FileResponse {
    set(headers: Record<string, string>): unknown;
    send(body: Buffer): unknown;
}

@Controller('rebate-agreement-document')
export class RebateAgreementDocumentController {
    constructor(private readonly documents: RebateAgreementDocumentService) {}

    // Public at the guard: every refusal (guest, hidden, missing) is the same 404.
    @Get(':uuid')
    @Allow(Permission.Public)
    async download(
        @Ctx() ctx: RequestContext,
        @Param('uuid') uuid: string,
        @Res() res: FileResponse,
    ): Promise<void> {
        const file = await this.documents.readForDownload(ctx, uuid);
        if (!file) throw new NotFoundException();
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${file.fileName}"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
        });
        res.send(file.data);
    }
}
