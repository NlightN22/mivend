import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { SiteLanguageService } from '@mivend/plugin-site-language';

import { CONTRACT_DOCUMENT_PATH, ContractDocumentService } from './contract-document.service';
import type { ContractDocument } from './contract-document.entity';
import { parseTemplateLanguage } from '../templates/template-language';

export function view(row: ContractDocument): Record<string, unknown> {
    return {
        uuid: row.uuid,
        contractId: String(row.contractId),
        templateKind: row.templateKind,
        number: row.number,
        amendmentId: row.amendmentId === null ? null : String(row.amendmentId),
        sourceFileUuid: row.sourceFileUuid,
        previousAnnexUuid: row.previousAnnexUuid,
        settlement: row.settlement,
        settledAt: row.settledAt,
        settledByActUuid: row.settledByActUuid,
        actAnnexUuid: row.actAnnexUuid,
        actOutcome: row.actOutcome,
        actState: row.actState,
        annexTermTo: row.annexTermTo,
        issuedAt: row.issuedAt,
        issuedByName: row.issuedByName,
        downloadUrl: `${CONTRACT_DOCUMENT_PATH}/${row.uuid}`,
    };
}

@Resolver()
export class ContractDocumentResolver {
    constructor(
        private readonly documents: ContractDocumentService,
        private readonly siteLanguage: SiteLanguageService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async contractDocuments(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<Array<Record<string, unknown>>> {
        return (await this.documents.list(ctx, args.contractId)).map(view);
    }

    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async printContractDocument(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            contractId: string;
            kind: string;
            amendmentId?: string | null;
            language?: string | null;
        },
    ): Promise<Record<string, unknown>> {
        return view(
            await this.documents.print(
                ctx,
                args.contractId,
                args.kind,
                args.amendmentId ?? null,
                args.language
                    ? parseTemplateLanguage(args.language)
                    : await this.siteLanguage.resolve(ctx),
            ),
        );
    }

    @Mutation()
    @Allow(CustomPermission.ManageContractFiles.Permission)
    async issueContractFileSheet(
        @Ctx() ctx: RequestContext,
        @Args() args: { fileUuid: string; language?: string | null },
    ): Promise<Record<string, unknown>> {
        return view(
            await this.documents.printRegistrationSheet(
                ctx,
                args.fileUuid,
                args.language
                    ? parseTemplateLanguage(args.language)
                    : await this.siteLanguage.resolve(ctx),
            ),
        );
    }
}
