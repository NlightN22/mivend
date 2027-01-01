import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { SiteLanguageService } from '@mivend/plugin-site-language';

import { parseTemplateLanguage } from '../templates/template-language';
import { view } from './contract-document.resolver';
import { EquipmentAnnexInput, EquipmentAnnexService } from './equipment-annex.service';

type AnnexArgs = Omit<EquipmentAnnexInput, 'language'> & {
    contractId: string;
    language?: string | null;
};

@Resolver()
export class EquipmentAnnexResolver {
    constructor(
        private readonly annexes: EquipmentAnnexService,
        private readonly siteLanguage: SiteLanguageService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterpartyCredit.Permission)
    async equipmentAnnexResidual(
        @Ctx() ctx: RequestContext,
        @Args() args: { annexUuid: string },
    ): Promise<Record<string, unknown>> {
        const { annex, currency, shortfallMinor } = await this.annexes.residual(
            ctx,
            args.annexUuid,
        );
        return {
            annexUuid: annex.uuid,
            currency,
            shortfallMinor,
            brandManufacturerId: annex.annexBrandId,
            writeOffPercent: annex.annexWriteOffPercent,
        };
    }

    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async issueEquipmentAnnex(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: AnnexArgs },
    ): Promise<Record<string, unknown>> {
        const { contractId, language, ...rest } = args.input;
        return view(
            await this.annexes.issue(ctx, contractId, {
                ...rest,
                language: language
                    ? parseTemplateLanguage(language)
                    : await this.siteLanguage.resolve(ctx),
            }),
        );
    }
}
