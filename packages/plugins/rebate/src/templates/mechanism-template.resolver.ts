import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { MechanismTemplateReadService, type TemplateView } from './mechanism-template-read.service';
import { MechanismTemplateError, MechanismTemplateService } from './mechanism-template.service';
import type { FieldRule, TemplateContent } from './mechanism-template.types';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageCommercialSettings.Permission;

type InputRule = Partial<FieldRule> & Pick<FieldRule, 'field' | 'presence'>;
type TemplateInput = Omit<TemplateContent, 'name' | 'purpose' | 'fieldRules'> & {
    name?: string | null;
    purpose?: string | null;
    fieldRules: InputRule[];
};

const content = (input: TemplateInput): TemplateContent => ({
    ...input,
    name: input.name ?? null,
    purpose: input.purpose ?? null,
    ladder: input.ladder ? { ...input.ladder, locked: input.ladder.locked ?? false } : null,
    fieldRules: input.fieldRules.map(r => ({
        field: r.field,
        presence: r.presence,
        default: r.default ?? null,
        min: r.min ?? null,
        max: r.max ?? null,
    })),
});

const userId = (ctx: RequestContext): number | null =>
    ctx.activeUserId ? Number(ctx.activeUserId) : null;

@Resolver()
export class MechanismTemplateResolver {
    constructor(
        private readonly templates: MechanismTemplateService,
        private readonly reads: MechanismTemplateReadService,
    ) {}

    @Query()
    @Allow(READ, MANAGE)
    mechanismTemplates(@Ctx() ctx: RequestContext): Promise<TemplateView[]> {
        return this.reads.list(ctx, ctx.userHasPermissions([MANAGE]));
    }

    @Query()
    @Allow(READ, MANAGE)
    mechanismTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<TemplateView | null> {
        return this.reads.one(ctx, args.uuid, ctx.userHasPermissions([MANAGE]));
    }

    @Query()
    @Allow(READ, MANAGE)
    mechanismTemplateOptions(@Ctx() ctx: RequestContext): Promise<Record<string, unknown>> {
        return this.reads.options(ctx);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    createMechanismTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: TemplateInput },
    ): Promise<TemplateView | null> {
        return this.write(ctx, () => this.templates.create(ctx, content(args.input), userId(ctx)));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    updateMechanismTemplateDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; expectedRevision: number; input: TemplateInput },
    ): Promise<TemplateView | null> {
        return this.write(ctx, () =>
            this.templates.updateDraft(ctx, args.uuid, args.expectedRevision, content(args.input)),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    publishMechanismTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; expectedRevision: number },
    ): Promise<TemplateView | null> {
        return this.write(ctx, () =>
            this.templates.publish(ctx, args.uuid, args.expectedRevision, userId(ctx)),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    createMechanismTemplateVersion(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<TemplateView | null> {
        return this.write(ctx, () => this.templates.newVersion(ctx, args.uuid, userId(ctx)));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    retireMechanismTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<TemplateView | null> {
        return this.write(ctx, () => this.templates.retire(ctx, args.uuid));
    }

    private async write(
        ctx: RequestContext,
        work: () => Promise<string>,
    ): Promise<TemplateView | null> {
        try {
            return await this.reads.one(ctx, await work(), true);
        } catch (error) {
            if (error instanceof MechanismTemplateError) {
                const issues = error.issues.length ? `:${error.issues.join(',')}` : '';
                throw new UserInputError(`mechanismTemplate.${error.code}${issues}`);
            }
            throw error;
        }
    }
}
