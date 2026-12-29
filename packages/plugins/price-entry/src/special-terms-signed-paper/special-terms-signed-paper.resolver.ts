import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import { DiscountGrantDraftService } from '../discount-grant-draft.service';
import { SpecialTermsSignedPaperService } from './special-terms-signed-paper.service';

const FILE_PATH = '/contract-file';

@Resolver()
export class SpecialTermsSignedPaperResolver {
    constructor(
        private readonly paper: SpecialTermsSignedPaperService,
        private readonly drafts: DiscountGrantDraftService,
        private readonly priceTypeAccess: PriceTypeAccessService,
    ) {}

    @Query()
    @Allow(Permission.ReadCatalog)
    async specialTermsSignedPaper(
        @Ctx() ctx: RequestContext,
        @Args() args: { entryId: string },
    ): Promise<Record<string, unknown> | null> {
        const uuid = await this.drafts.scopeUuid(
            ctx,
            args.entryId,
            await this.priceTypeAccess.allowedCodes(ctx),
        );
        const view = await this.paper.view(ctx, uuid);
        if (!view) return null;
        return {
            subjectUuid: uuid,
            contractId: String(view.contractId),
            contractNumber: view.contractNumber,
            required: view.required,
            missing: view.missing,
            attached: view.attached.map(a => ({
                uuid: a.fileUuid,
                kind: a.kind,
                fileName: a.fileName,
                downloadUrl: `${FILE_PATH}/${a.fileUuid}`,
            })),
        };
    }
}
