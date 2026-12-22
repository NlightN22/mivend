import { Args, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import type { ID } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { RebateAgreementError } from '../rebate-agreement.service';
import { assertSeesPartners } from '../rebate-identity';
import { RebateReadService } from '../rebate-read.service';
import { RebateVisibilityService } from '../rebate-visibility.service';
import { RebateCoveredContractsService } from './rebate-covered-contracts.service';
import { RebateSignedDocumentsService } from './rebate-signed-documents.service';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageRebateAgreement.Permission;
const FILE_PATH = '/contract-file';

function contractKey(id: ID): number {
    const value = Number(id);
    if (!Number.isInteger(value)) throw new UserInputError('rebate.CONTRACT_NOT_OF_PARTNER');
    return value;
}

@Resolver()
export class RebateSignedDocumentsResolver {
    constructor(
        private readonly documents: RebateSignedDocumentsService,
        private readonly covered: RebateCoveredContractsService,
        private readonly agreements: RebateReadService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    async rebateAgreementSignedDocuments(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        const view = await this.documents.view(ctx, args.uuid);
        if (!view) return null;
        return {
            agreementUuid: args.uuid,
            defaulted: view.defaulted,
            blocking: view.blocking,
            complete: view.documents.every(d => d.missing.length === 0),
            contracts: view.documents.map(d => ({
                ...d,
                attached: d.attached.map(a => ({
                    uuid: a.fileUuid,
                    kind: a.kind,
                    fileName: a.fileName,
                    downloadUrl: `${FILE_PATH}/${a.fileUuid}`,
                })),
            })),
        };
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async setRebateAgreementCoveredContracts(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; contractIds: ID[] },
    ): Promise<Record<string, unknown> | null> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        try {
            await this.covered.set(ctx, args.uuid, args.contractIds.map(contractKey));
        } catch (error) {
            if (error instanceof RebateAgreementError) {
                const issues = error.issues.length ? `:${error.issues.join(',')}` : '';
                throw new UserInputError(`rebate.${error.code}${issues}`);
            }
            throw error;
        }
        return this.agreements.agreement(ctx, args.uuid);
    }
}

@Resolver('RebateAgreement')
export class RebateAgreementCoveredContractsResolver {
    constructor(private readonly documents: RebateSignedDocumentsService) {}

    @ResolveField()
    async coveredContracts(
        @Ctx() ctx: RequestContext,
        @Parent() parent: { uuid: string },
    ): Promise<unknown[]> {
        return this.documents.covered(ctx, parent.uuid);
    }
}
