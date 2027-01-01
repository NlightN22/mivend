import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractFileReadService, type ContractListInput } from './contract-file-read.service';
import { ContractFileRefusalError } from './contract-file-errors';
import { ContractFileConfirmService } from './contract-file-confirm.service';
import { ContractFileService, type UploadedFile } from './contract-file.service';
import { toGqlFile } from './contract-file-view';

@Resolver()
export class ContractFileAdminResolver {
    constructor(
        private readonly files: ContractFileService,
        private readonly confirms: ContractFileConfirmService,
        private readonly reads: ContractFileReadService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async counterpartyContracts(
        @Ctx() ctx: RequestContext,
        @Args() args: ContractListInput & { counterpartyId: string },
    ): Promise<unknown> {
        const page = await this.reads.contractsOf(ctx, String(args.counterpartyId), args);
        return {
            totalItems: page.totalItems,
            items: page.items.map(c => ({ ...c, files: c.files.map(toGqlFile) })),
        };
    }

    @Mutation()
    @Allow(CustomPermission.ManageContractFiles.Permission)
    async uploadContractFile(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            contractId: string;
            kind: string;
            amendmentId?: string | null;
            subjectType?: string | null;
            subjectUuid?: string | null;
            file: Promise<UploadedFile>;
        },
    ): Promise<unknown> {
        const saved = await this.files.upload(ctx, {
            contractId: String(args.contractId),
            kind: args.kind,
            amendmentId: args.amendmentId,
            subjectType: args.subjectType,
            subjectUuid: args.subjectUuid,
            file: args.file,
        });
        const own = (await this.reads.filesOfContracts(ctx, [saved.contractId], true)).find(
            f => f.uuid === saved.uuid,
        );
        if (!own) throw new ContractFileRefusalError('fileNotFound');
        return toGqlFile(own);
    }

    @Mutation()
    @Allow(CustomPermission.ManageContractFiles.Permission)
    async confirmContractFile(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            uuid: string;
            origin: string;
            signedOn: string;
            acknowledgeMismatch?: boolean | null;
        },
    ): Promise<unknown> {
        const saved = await this.confirms.confirm(ctx, { fileUuid: args.uuid, ...args });
        return this.viewOf(ctx, saved.contractId, saved.uuid);
    }

    @Mutation()
    @Allow(CustomPermission.ManageContractFiles.Permission)
    async correctContractFileConfirmation(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            uuid: string;
            origin: string;
            signedOn: string;
            acknowledgeMismatch?: boolean | null;
        },
    ): Promise<unknown> {
        const saved = await this.confirms.correct(ctx, { fileUuid: args.uuid, ...args });
        return this.viewOf(ctx, saved.contractId, saved.uuid);
    }

    private async viewOf(ctx: RequestContext, contractId: number, uuid: string): Promise<unknown> {
        const own = (await this.reads.filesOfContracts(ctx, [contractId], true)).find(
            f => f.uuid === uuid,
        );
        if (!own) throw new ContractFileRefusalError('fileNotFound');
        return toGqlFile(own);
    }

    @Mutation()
    @Allow(CustomPermission.ManageContractFiles.Permission)
    deleteContractFile(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<boolean> {
        return this.files.remove(ctx, args.uuid);
    }
}

@Resolver()
export class ContractFileShopResolver {
    constructor(private readonly reads: ContractFileReadService) {}

    @Query()
    @Allow(Permission.Authenticated)
    async myContractFiles(
        @Ctx() ctx: RequestContext,
        @Args() args: { skip?: number; take?: number },
    ): Promise<unknown> {
        const page = await this.reads.myFiles(ctx, args);
        return { totalItems: page.totalItems, items: page.items.map(toGqlFile) };
    }
}
