import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CONTRACT_DOCUMENT_PATH, ContractDocumentService } from './contract-document.service';
import type { ContractDocument } from './contract-document.entity';
import { parseTemplateLanguage } from '../templates/template-language';

function view(row: ContractDocument): Record<string, unknown> {
    return {
        uuid: row.uuid,
        contractId: String(row.contractId),
        templateKind: row.templateKind,
        number: row.number,
        amendmentId: row.amendmentId === null ? null : String(row.amendmentId),
        issuedAt: row.issuedAt,
        issuedByName: row.issuedByName,
        downloadUrl: `${CONTRACT_DOCUMENT_PATH}/${row.uuid}`,
    };
}

@Resolver()
export class ContractDocumentResolver {
    constructor(private readonly documents: ContractDocumentService) {}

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
                parseTemplateLanguage(args.language),
            ),
        );
    }
}
