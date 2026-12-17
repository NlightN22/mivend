import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { DocumentTemplate } from '../entities/document-template.entity';
import { DocumentTemplateService, type UploadedTemplateFile } from './document-template.service';
import { MAX_TEMPLATE_BYTES } from './template-engine';
import { findTemplateKind } from './template-kinds';

function view(kind: string, row: DocumentTemplate | null): Record<string, unknown> {
    const definition = findTemplateKind(kind)!;
    return {
        kind,
        label: definition.label,
        uploaded: row !== null,
        approved: row?.approved ?? false,
        fileName: row?.fileName ?? null,
        bodySha256: row?.bodySha256 ?? null,
        approvedByName: row?.approvedByName ?? null,
        approvedAt: row?.approvedAt ?? null,
        uploadedByName: row?.uploadedByName ?? null,
        uploadedAt: row?.uploadedAt ?? null,
        maxBytes: MAX_TEMPLATE_BYTES,
        placeholders: definition.placeholders,
    };
}

@Resolver()
export class DocumentTemplateAdminResolver {
    constructor(private readonly templates: DocumentTemplateService) {}

    @Query()
    @Allow(CustomPermission.ReadDocumentTemplate.Permission)
    async documentTemplates(@Ctx() ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        return (await this.templates.list(ctx)).map(e => view(e.kind, e.row));
    }

    @Query()
    @Allow(CustomPermission.ReadDocumentTemplate.Permission)
    async documentTemplateBody(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string },
    ): Promise<Record<string, unknown>> {
        const { row, html } = await this.templates.body(ctx, args.kind);
        return { kind: row.kind, html, bodySha256: row.bodySha256 };
    }

    @Mutation()
    @Allow(CustomPermission.ManageDocumentTemplates.Permission)
    async uploadDocumentTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string; file: Promise<UploadedTemplateFile> },
    ): Promise<Record<string, unknown>> {
        return view(args.kind, await this.templates.upload(ctx, args.kind, args.file));
    }

    @Mutation()
    @Allow(CustomPermission.ApproveDocumentTemplate.Permission)
    async approveDocumentTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string; bodySha256?: string | null },
    ): Promise<Record<string, unknown>> {
        return view(args.kind, await this.templates.approve(ctx, args.kind, args.bodySha256));
    }
}
