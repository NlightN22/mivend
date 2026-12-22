import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { assertSeesPartners } from '../rebate-identity';
import { RebateVisibilityService } from '../rebate-visibility.service';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { RebateAgreementDocument } from '../entities/rebate-agreement-document.entity';
import { RebateAgreementDocumentService } from './rebate-agreement-document.service';

export const REBATE_DOCUMENT_PATH = '/rebate-agreement-document';

function view(row: RebateAgreementDocument): Record<string, unknown> {
    return {
        uuid: row.uuid,
        agreementUuid: row.agreementUuid,
        templateKind: row.templateKind,
        number: row.number,
        reportMonth: row.reportMonth,
        issuedAt: row.issuedAt,
        issuedByName: row.issuedByName,
        organizationName: row.organizationName,
        downloadUrl: `${REBATE_DOCUMENT_PATH}/${row.uuid}`,
    };
}

@Resolver()
export class RebateAgreementDocumentResolver {
    constructor(
        private readonly documents: RebateAgreementDocumentService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadRebate.Permission)
    async rebateAgreementDocuments(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Array<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        return (await this.documents.list(ctx, args.uuid)).map(view);
    }

    @Mutation()
    @Allow(CustomPermission.ManageRebateAgreement.Permission)
    async printRebateAgreementSupplement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        return view(await this.documents.printSupplement(ctx, args.uuid));
    }

    @Mutation()
    @Allow(CustomPermission.ManageRebateAgreement.Permission)
    async printRebateAgreementAnnex(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        return view(await this.documents.printAnnex(ctx, args.uuid));
    }

    @Mutation()
    @Allow(CustomPermission.ManageRebateAgreement.Permission)
    async printRebateAccrualReport(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; month: string },
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        return view(await this.documents.printAccrualReport(ctx, args.uuid, args.month));
    }
}
