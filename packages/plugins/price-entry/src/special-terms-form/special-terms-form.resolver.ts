import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    PriceTypeAccessService,
} from '@mivend/plugin-access-control';

import {
    SPECIAL_TERMS_FORM_PATH,
    SpecialTermsFormService,
    type FormViewer,
} from './special-terms-form.service';
import type { SpecialTermsForm } from './special-terms-form.entity';

function view(row: SpecialTermsForm): Record<string, unknown> {
    return {
        uuid: row.uuid,
        number: row.number,
        entryId: row.entryId === null ? null : String(row.entryId),
        issuedAt: row.issuedAt,
        issuedByName: row.issuedByName,
        downloadUrl: `${SPECIAL_TERMS_FORM_PATH}/${row.uuid}`,
    };
}

@Resolver()
export class SpecialTermsFormResolver {
    constructor(
        private readonly forms: SpecialTermsFormService,
        private readonly priceTypeAccess: PriceTypeAccessService,
        private readonly accessScope: AccessScopeService,
    ) {}

    private async viewer(ctx: RequestContext): Promise<FormViewer> {
        return {
            allowedPriceTypeCodes: await this.priceTypeAccess.allowedCodes(ctx),
            administratorId: (await this.accessScope.getActorAdministrator(ctx))?.id ?? null,
        };
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async specialTermsForms(
        @Ctx() ctx: RequestContext,
        @Args() args: { entryId: string },
    ): Promise<Array<Record<string, unknown>>> {
        return (await this.forms.list(ctx, args.entryId, await this.viewer(ctx))).map(view);
    }

    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async printSpecialTermsForm(
        @Ctx() ctx: RequestContext,
        @Args() args: { entryId: string },
    ): Promise<Record<string, unknown>> {
        return view(await this.forms.printFilled(ctx, args.entryId, await this.viewer(ctx)));
    }

    @Mutation()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    async printBlankSpecialTermsForm(@Ctx() ctx: RequestContext): Promise<Record<string, unknown>> {
        return view(await this.forms.printBlank(ctx));
    }
}
