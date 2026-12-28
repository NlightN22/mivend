import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { AccessScopeService, PriceTypeAccessService } from '@mivend/plugin-access-control';

import { SpecialTermsFormService } from './special-terms-form.service';

interface FileResponse {
    set(headers: Record<string, string>): unknown;
    send(body: Buffer): unknown;
}

@Controller('special-terms-form')
export class SpecialTermsFormController {
    constructor(
        private readonly forms: SpecialTermsFormService,
        private readonly priceTypeAccess: PriceTypeAccessService,
        private readonly accessScope: AccessScopeService,
    ) {}

    // Public at the guard: every refusal (guest, hidden, missing) is the same 404.
    @Get(':uuid')
    @Allow(Permission.Public)
    async download(
        @Ctx() ctx: RequestContext,
        @Param('uuid') uuid: string,
        @Res() res: FileResponse,
    ): Promise<void> {
        const viewer = ctx.activeUserId
            ? {
                  allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
                  administratorId: (await this.accessScope.getActorAdministrator(ctx))?.id ?? null,
              }
            : { allowedPriceTypeCodes: [], administratorId: null };
        const file = await this.forms.readForDownload(ctx, uuid, viewer);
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
