import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'node:crypto';
import { administratorName, sha256Hex, withAggregateLock } from 'shared';

import { loggerCtx } from '../constants';
import { DocumentTemplate } from '../entities/document-template.entity';
import { MAX_TEMPLATE_BYTES, validateTemplateBody } from './template-engine';
import { TemplateError } from './template-errors';
import {
    DOCUMENT_TEMPLATE_KEY_PREFIX,
    DocumentTemplateStorageService,
} from './document-template-storage.service';
import {
    FALLBACK_TEMPLATE_LANGUAGE,
    TEMPLATE_LANGUAGES,
    type TemplateLanguage,
} from './template-language';
import { defaultBody, type BodySource } from './default-bodies';
import { findTemplateKind, TEMPLATE_KINDS } from './template-kinds';

export interface UploadedTemplateFile {
    filename?: string;
    createReadStream?: () => AsyncIterable<Buffer | string>;
}

async function readBounded(file: UploadedTemplateFile): Promise<Buffer> {
    if (!file.createReadStream) throw new TemplateError('notReceived');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of file.createReadStream()) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += part.length;
        if (size > MAX_TEMPLATE_BYTES) throw new TemplateError('tooLarge', [], MAX_TEMPLATE_BYTES);
        chunks.push(part);
    }
    return Buffer.concat(chunks);
}

function decodeUtf8(data: Buffer): string {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
        throw new TemplateError('notText');
    }
}

@Injectable()
export class DocumentTemplateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly storage: DocumentTemplateStorageService,
    ) {}

    async list(
        ctx: RequestContext,
    ): Promise<Array<{ kind: string; language: TemplateLanguage; row: DocumentTemplate | null }>> {
        const rows = await this.connection.getRepository(ctx, DocumentTemplate).find({ take: 200 });
        return TEMPLATE_KINDS.flatMap(k =>
            TEMPLATE_LANGUAGES.map(language => ({
                kind: k.kind,
                language,
                row: rows.find(r => r.kind === k.kind && r.language === language) ?? null,
            })),
        );
    }

    async body(
        ctx: RequestContext,
        kind: string,
        language: TemplateLanguage = FALLBACK_TEMPLATE_LANGUAGE,
    ): Promise<{ row: DocumentTemplate; html: string }> {
        this.assertKind(kind);
        const row = await this.find(ctx, kind, language);
        if (!row) throw new TemplateError('notFound', [kind]);
        return { row, html: await this.readHtml(row) };
    }

    // The language of the body a print will use: the requested one when approved, else the Russian fallback.
    async printLanguage(
        ctx: RequestContext,
        kind: string,
        requested: TemplateLanguage,
    ): Promise<TemplateLanguage> {
        this.assertKind(kind);
        if (requested !== FALLBACK_TEMPLATE_LANGUAGE) {
            const row = await this.find(ctx, kind, requested);
            if (row?.approved || (!row && defaultBody(kind, requested) !== null)) return requested;
        }
        return FALLBACK_TEMPLATE_LANGUAGE;
    }

    // The one door for printing: exactly this language's body, and only when approved; the ru fallback is printLanguage's job.
    async approvedBody(
        ctx: RequestContext,
        kind: string,
        language: TemplateLanguage = FALLBACK_TEMPLATE_LANGUAGE,
    ): Promise<{ html: string; source: BodySource }> {
        this.assertKind(kind);
        const row = await this.find(ctx, kind, language);
        if (row?.approved) return { html: await this.readHtml(row), source: 'uploaded' };
        const fallback = row ? null : defaultBody(kind, language);
        if (fallback !== null) return { html: fallback, source: 'default' };
        throw row
            ? new TemplateError('notApproved', [kind])
            : new TemplateError('notFound', [kind]);
    }

    // The file is written under a new key first; the row switches to it under the kind lock and the old file is removed after the commit.
    async upload(
        ctx: RequestContext,
        kind: string,
        file: Promise<UploadedTemplateFile>,
        language: TemplateLanguage = FALLBACK_TEMPLATE_LANGUAGE,
    ): Promise<DocumentTemplate> {
        this.assertKind(kind);
        const upload = await file;
        const data = await readBounded(upload);
        if (data.length === 0) throw new TemplateError('empty');
        validateTemplateBody(kind, decodeUtf8(data));
        const uploadedByName = await administratorName(this.connection, ctx);
        const fileKey = `${DOCUMENT_TEMPLATE_KEY_PREFIX}${randomUUID()}.html`;
        await this.storage.write(fileKey, data);
        let result: { saved: DocumentTemplate; replacedKey: string | null };
        try {
            result = await withAggregateLock(
                this.connection,
                ctx,
                `document-template:${kind}:${language}`,
                async tx => {
                    const repo = this.connection.getRepository(tx, DocumentTemplate);
                    const current = await repo.findOne({ where: { kind, language } });
                    const previousKey = current?.fileKey ?? null;
                    const fields = {
                        fileKey,
                        fileName: upload.filename || `${kind}.html`,
                        bodySha256: sha256Hex(data),
                        approved: false,
                        approvedByName: null,
                        approvedAt: null,
                        uploadedByName,
                        uploadedAt: new Date(),
                    };
                    const saved = await repo.save(
                        current
                            ? Object.assign(current, fields)
                            : repo.create({ kind, language, ...fields }),
                    );
                    return {
                        saved,
                        replacedKey: previousKey,
                    };
                },
            );
        } catch (e) {
            await this.removeFile(fileKey);
            throw e;
        }
        if (result.replacedKey) await this.removeFile(result.replacedKey);
        return result.saved;
    }

    // Idempotent; bodySha256 pins the body the approver read, so a body uploaded meanwhile is never approved unseen.
    async approve(
        ctx: RequestContext,
        kind: string,
        bodySha256: string,
        language: TemplateLanguage = FALLBACK_TEMPLATE_LANGUAGE,
    ): Promise<DocumentTemplate> {
        this.assertKind(kind);
        if (!bodySha256) throw new TemplateError('hashRequired');
        const approverName = await administratorName(this.connection, ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            `document-template:${kind}:${language}`,
            async tx => {
                const repo = this.connection.getRepository(tx, DocumentTemplate);
                const row = await repo.findOne({ where: { kind, language } });
                if (!row) throw new TemplateError('notFound', [kind]);
                if (bodySha256 !== row.bodySha256) throw new TemplateError('changed', [kind]);
                if (row.approved) return row;
                row.approved = true;
                row.approvedByName = approverName;
                row.approvedAt = new Date();
                return repo.save(row);
            },
        );
    }

    private find(
        ctx: RequestContext,
        kind: string,
        language: TemplateLanguage,
    ): Promise<DocumentTemplate | null> {
        return this.connection
            .getRepository(ctx, DocumentTemplate)
            .findOne({ where: { kind, language } });
    }

    private async readHtml(row: DocumentTemplate): Promise<string> {
        const data = await this.storage.read(row.fileKey);
        if (!data) throw new TemplateError('notFound', [row.kind]);
        return data.toString('utf8');
    }

    private assertKind(kind: string): void {
        if (!findTemplateKind(kind)) throw new TemplateError('unknownKind', [kind]);
    }

    private async removeFile(key: string): Promise<void> {
        try {
            await this.storage.remove(key);
        } catch (e) {
            Logger.error(`Could not remove template file ${key}: ${String(e)}`, loggerCtx);
        }
    }
}
