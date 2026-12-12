import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ScopeError } from './scope-errors';
import { toSubjectId, toSubjectType, toTree, toUuid, type GroupInput } from './scope-input';
import { ScopeFreezeService } from './scope-freeze.service';
import { ScopePreviewService, type ScopeCheck, type ScopePreview } from './scope-preview.service';
import { ScopeSaveService } from './scope-save.service';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';
import { loadScopeByOwner, loadScopeByUuid, type StoredScope } from './scope-store';
import { SliceCatalogService, type CatalogSlice } from './slice-catalog.service';

const MANAGE = CustomPermission.ManageCommercialScope.Permission;

interface SaveArgs {
    input: {
        ownerType: string;
        ownerUuid: string;
        purpose?: string | null;
        subjectType: string;
        tree: GroupInput;
        expectedVersion?: number | null;
    };
}

@Resolver()
export class CommercialScopeResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly catalog: SliceCatalogService,
        private readonly preview: ScopePreviewService,
        private readonly saver: ScopeSaveService,
        private readonly freezer: ScopeFreezeService,
        private readonly saved: ScopeSavedEvaluationService,
    ) {}

    @Query()
    @Allow(MANAGE)
    scopeSlices(
        @Ctx() ctx: RequestContext,
        @Args() args: { context?: string | null },
    ): Promise<CatalogSlice[]> {
        return this.catalog.list(ctx, args.context);
    }

    @Query()
    @Allow(MANAGE)
    previewScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { subjectType: string; tree: GroupInput },
    ): Promise<ScopePreview> {
        return this.preview.preview(ctx, toSubjectType(args.subjectType), toTree(args.tree));
    }

    @Query()
    @Allow(MANAGE)
    checkScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { subjectType: string; tree: GroupInput; subjectId: string },
    ): Promise<ScopeCheck> {
        return this.preview.check(
            ctx,
            toSubjectType(args.subjectType),
            toTree(args.tree),
            toSubjectId(args.subjectId),
        );
    }

    @Query()
    @Allow(MANAGE)
    async applicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            uuid?: string | null;
            ownerType?: string | null;
            ownerUuid?: string | null;
            purpose?: string | null;
        },
    ): Promise<StoredScope | null> {
        if (args.uuid) return loadScopeByUuid(this.connection, ctx, toUuid(args.uuid));
        if (!args.ownerType || !args.ownerUuid) throw new ScopeError('notFound');
        return loadScopeByOwner(this.connection, ctx, {
            ownerType: args.ownerType,
            ownerUuid: toUuid(args.ownerUuid),
            purpose: args.purpose?.trim() || 'main',
        });
    }

    @Query()
    @Allow(MANAGE)
    async checkApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; subjectId: string },
    ): Promise<ScopeCheck> {
        const answer = await this.saved.evaluate(ctx, toUuid(args.uuid), [
            toSubjectId(args.subjectId),
        ]);
        const [evaluation] = answer.subjects;
        if (!evaluation) throw new ScopeError('subjectNotFound');
        return {
            subjectType: answer.subjectType,
            scopeVersion: answer.scopeVersion,
            mode: answer.mode,
            dataDate: answer.dataDate,
            result: evaluation.result,
            evaluation,
        };
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    saveApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: SaveArgs,
    ): Promise<StoredScope> {
        const { input } = args;
        return this.saver.save(ctx, {
            ownerType: input.ownerType,
            ownerUuid: toUuid(input.ownerUuid),
            purpose: input.purpose,
            subjectType: toSubjectType(input.subjectType),
            tree: toTree(input.tree),
            expectedVersion: input.expectedVersion,
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    freezeApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<StoredScope> {
        return this.freezer.freeze(ctx, toUuid(args.uuid));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    unfreezeApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<StoredScope> {
        return this.freezer.unfreeze(ctx, toUuid(args.uuid));
    }
}
