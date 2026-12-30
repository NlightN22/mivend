import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { DocumentTemplate } from '../entities/document-template.entity';
import { DocumentTemplateService, type UploadedTemplateFile } from './document-template.service';
import { MAX_TEMPLATE_BYTES } from './template-engine';
import { findTemplateKind } from './template-kinds';
import { parseTemplateLanguage } from './template-language';

function view(
    kind: string,
    language: string,
    row: DocumentTemplate | null,
): Record<string, unknown> {
    const definition = findTemplateKind(kind)!;
    return {
        kind,
        language: row?.language ?? language,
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
        return (await this.templates.list(ctx)).map(e => view(e.kind, e.language, e.row));
    }

    @Query()
    @Allow(CustomPermission.ReadDocumentTemplate.Permission)
    async documentTemplateBody(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string; language?: string | null },
    ): Promise<Record<string, unknown>> {
        const { row, html } = await this.templates.body(
            ctx,
            args.kind,
            parseTemplateLanguage(args.language),
        );
        return { kind: row.kind, language: row.language, html, bodySha256: row.bodySha256 };
    }

    @Mutation()
    @Allow(CustomPermission.ManageDocumentTemplates.Permission)
    async uploadDocumentTemplate(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { kind: string; file: Promise<UploadedTemplateFile>; language?: string | null },
    ): Promise<Record<string, unknown>> {
        const language = parseTemplateLanguage(args.language);
        const row = await this.templates.upload(ctx, args.kind, args.file, language);
        return view(args.kind, language, row);
    }

    @Mutation()
    @Allow(CustomPermission.ApproveDocumentTemplate.Permission)
    async approveDocumentTemplate(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string; bodySha256: string; language?: string | null },
    ): Promise<Record<string, unknown>> {
        const language = parseTemplateLanguage(args.language);
        const row = await this.templates.approve(ctx, args.kind, args.bodySha256, language);
        return view(args.kind, language, row);
    }
}
