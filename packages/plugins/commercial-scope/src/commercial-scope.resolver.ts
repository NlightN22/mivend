import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { assertMayUseTree } from './scope-access';
import { ScopeError } from './scope-errors';
import { ScopeOptionsService, type ScopeValueOption } from './scope-options';
import { toSubjectId, toSubjectType, toTree, toUuid, type GroupInput } from './scope-input';
import { ScopeFreezeService } from './scope-freeze.service';
import { ScopePreviewService, type ScopeCheck, type ScopePreview } from './scope-preview.service';
import { flattenCriteria } from './scope-validate';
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
        private readonly options: ScopeOptionsService,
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
        @Args() args: { subjectType: string; tree: GroupInput; skip?: number | null },
    ): Promise<ScopePreview> {
        return this.preview.preview(
            ctx,
            toSubjectType(args.subjectType),
            toTree(args.tree),
            args.skip ?? 0,
        );
    }

    @Query()
    @Allow(MANAGE)
    scopeRegionOptions(
        @Ctx() ctx: RequestContext,
        @Args() args: { search: string },
    ): Promise<ScopeValueOption[]> {
        return this.options.regions(ctx, args.search);
    }

    @Query()
    @Allow(MANAGE)
    scopeValueOptions(
        @Ctx() ctx: RequestContext,
        @Args() args: { sliceKey: string; search: string },
    ): Promise<ScopeValueOption[]> {
        return this.options.values(ctx, args.sliceKey, args.search);
    }

    @Query()
    @Allow(MANAGE)
    scopeValueLabels(
        @Ctx() ctx: RequestContext,
        @Args() args: { sliceKey: string; ids: string[] },
    ): Promise<ScopeValueOption[]> {
        return this.options.labels(ctx, args.sliceKey, args.ids);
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
        let scope: StoredScope | null;
        if (args.uuid) scope = await loadScopeByUuid(this.connection, ctx, toUuid(args.uuid));
        else if (args.ownerType && args.ownerUuid) {
            scope = await loadScopeByOwner(this.connection, ctx, {
                ownerType: args.ownerType,
                ownerUuid: toUuid(args.ownerUuid),
                purpose: args.purpose?.trim() || 'main',
            });
        } else throw new ScopeError('notFound');
        if (scope) assertMayUseTree(ctx, flattenCriteria(scope.tree));
        return scope;
    }

    @Query()
    @Allow(MANAGE)
    async checkApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; subjectId: string },
    ): Promise<ScopeCheck> {
        const answer = await this.saved.evaluate(
            ctx,
            toUuid(args.uuid),
            [toSubjectId(args.subjectId)],
            { enforceAccess: true, limitToCaller: true },
        );
        const [evaluation] = answer.subjects;
        if (!evaluation) throw new ScopeError('subjectNotFound');
        return {
            subjectType: answer.subjectType,
            scopeVersion: answer.scopeVersion,
            mode: answer.mode,
            dataDate: answer.dataDate,
            result: evaluation.result,
            evaluation,
            limited: answer.limited,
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
    async freezeApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<StoredScope> {
        await this.assertReadable(ctx, args.uuid);
        return this.freezer.freeze(ctx, toUuid(args.uuid));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async unfreezeApplicabilityScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<StoredScope> {
        await this.assertReadable(ctx, args.uuid);
        return this.freezer.unfreeze(ctx, toUuid(args.uuid));
    }

    private async assertReadable(ctx: RequestContext, uuid: string): Promise<void> {
        const scope = await loadScopeByUuid(this.connection, ctx, toUuid(uuid));
        if (scope) assertMayUseTree(ctx, flattenCriteria(scope.tree));
    }
}
