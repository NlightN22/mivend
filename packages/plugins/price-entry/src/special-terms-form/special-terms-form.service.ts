import { Inject, Injectable, Logger } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import {
    RebateDocumentRenderPort,
    SPECIAL_TERMS_COMMITMENT_FORM_KIND,
} from '@mivend/plugin-rebate';
import { randomUUID } from 'node:crypto';
import { administratorName, OBJECT_STORE, type ObjectStore } from 'shared';

import type { DiscountRegistryEntry } from '../discount-registry-entry.entity';
import { DiscountRegistryService } from '../discount-registry.service';
import { SpecialTermsForm } from './special-terms-form.entity';
import { loadFormSource } from './special-terms-form.sources';
import { blankValues, formValues } from './special-terms-form-values';

export const SPECIAL_TERMS_FORM_PATH = '/special-terms-form';
const KEY_PREFIX = 'special-terms-forms/';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 50;
const loggerCtx = 'SpecialTermsForm';

// Visibility is the special terms card's own: the caller passes the price types and the viewer it already resolved.
export interface FormViewer {
    allowedPriceTypeCodes: string[];
    administratorId: string | null;
}

@Injectable()
export class SpecialTermsFormService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: DiscountRegistryService,
        private readonly renderer: RebateDocumentRenderPort,
        private readonly numbering: NumberingService,
        @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    ) {}

    // Renders the approved template, keeps the PDF and records it; every print is a new row, a stored file is never re-rendered.
    async printFilled(
        ctx: RequestContext,
        entryId: string,
        viewer: FormViewer,
    ): Promise<SpecialTermsForm> {
        const entry = await this.visibleEntry(ctx, entryId, viewer);
        const source = await loadFormSource(this.connection, ctx, entry);
        return this.issue(ctx, Number(entry.id), formValues(source), source.number);
    }

    async printBlank(ctx: RequestContext): Promise<SpecialTermsForm> {
        return this.issue(ctx, null, blankValues(), null);
    }

    async list(
        ctx: RequestContext,
        entryId: string,
        viewer: FormViewer,
    ): Promise<SpecialTermsForm[]> {
        if (!ctx.userHasPermissions([CustomPermission.RequestDiscountGrantApproval.Permission])) {
            throw new ForbiddenError();
        }
        const entry = await this.visibleEntry(ctx, entryId, viewer);
        return this.connection.getRepository(ctx, SpecialTermsForm).find({
            where: { entryId: Number(entry.id) },
            order: { issuedAt: 'DESC', id: 'DESC' },
            take: LIST_LIMIT,
        });
    }

    // A hidden, missing or malformed id all answer null; the right to print is the right to read the forms.
    async readForDownload(
        ctx: RequestContext,
        uuid: string,
        viewer: FormViewer,
    ): Promise<{ fileName: string; data: Buffer } | null> {
        if (!UUID_RE.test(uuid)) return null;
        if (!ctx.userHasPermissions([CustomPermission.RequestDiscountGrantApproval.Permission])) {
            return null;
        }
        const row = await this.connection
            .getRepository(ctx, SpecialTermsForm)
            .findOne({ where: { uuid: uuid.toLowerCase() } });
        if (!row) return null;
        if (row.entryId !== null) {
            try {
                await this.visibleEntry(ctx, String(row.entryId), viewer);
            } catch (e) {
                if (e instanceof ForbiddenError) return null;
                throw e;
            }
        }
        const data = await this.store.get(row.fileKey);
        return data ? { fileName: `${row.uuid}.pdf`, data } : null;
    }

    private async issue(
        ctx: RequestContext,
        entryId: number | null,
        values: ReturnType<typeof formValues>,
        termsNumber: string | null,
    ): Promise<SpecialTermsForm> {
        const number = await this.numbering.next(ctx, 'special-terms-form');
        const uuid = randomUUID();
        const issued = await this.renderer.renderIssued(
            ctx,
            SPECIAL_TERMS_COMMITMENT_FORM_KIND,
            { ...values, documentNumber: termsNumber ? `${termsNumber}-${number}` : number },
            { uuid, number },
        );
        const fileKey = `${KEY_PREFIX}${uuid}.pdf`;
        await this.store.put(fileKey, issued.pdf, 'application/pdf');
        try {
            const repo = this.connection.getRepository(ctx, SpecialTermsForm);
            return await repo.save(
                repo.create({
                    uuid,
                    entryId,
                    number,
                    fileKey,
                    language: issued.language,
                    bodySha256: issued.bodySha256,
                    bodySource: issued.bodySource,
                    contentSha256: issued.contentSha256,
                    issuedAt: new Date(),
                    issuedByName: await administratorName(this.connection, ctx),
                }),
            );
        } catch (e) {
            await this.store.delete(fileKey).catch(err => {
                Logger.error(`Could not remove form file ${fileKey}: ${String(err)}`, loggerCtx);
            });
            throw e;
        }
    }

    private async visibleEntry(
        ctx: RequestContext,
        entryId: string,
        viewer: FormViewer,
    ): Promise<DiscountRegistryEntry> {
        const entry = await this.registry.findVisibleById(
            ctx,
            entryId,
            viewer.allowedPriceTypeCodes,
            viewer.administratorId,
        );
        if (!entry) throw new ForbiddenError();
        return entry;
    }
}
