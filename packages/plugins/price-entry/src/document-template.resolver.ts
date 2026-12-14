import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { TEMPLATED_KINDS, type TemplatedKind } from './document-template-rules';
import { DocumentTemplateService, type DocumentTemplateOptions } from './document-template.service';

@Resolver()
export class DocumentTemplateResolver {
    constructor(private readonly templates: DocumentTemplateService) {}

    @Query()
    @Allow(CustomPermission.RequestDiscountGrantApproval.Permission)
    documentTemplateOptions(
        @Ctx() ctx: RequestContext,
        @Args() args: { documentKind: string },
    ): Promise<DocumentTemplateOptions> {
        if (!TEMPLATED_KINDS.includes(args.documentKind as TemplatedKind)) {
            throw new UserInputError('Unknown document kind');
        }
        return this.templates.options(ctx, args.documentKind as TemplatedKind);
    }
}
