import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { TEMPLATE_COLUMNS, rowContent, type TemplateRow } from './mechanism-template-row';
import {
    draftIssues,
    publishIssues,
    templateDefinition,
    type TemplateIssue,
} from './mechanism-template-validate';
import type { TemplateContent } from './mechanism-template.types';

export class MechanismTemplateError extends Error {
    constructor(
        readonly code:
            | 'NOT_FOUND'
            | 'NOT_DRAFT'
            | 'STALE'
            | 'DRAFT_EXISTS'
            | 'ALREADY_RETIRED'
            | 'ROLE_UNKNOWN'
            | 'INVALID',
        readonly issues: TemplateIssue[] = [],
    ) {
        super(code);
    }
}

// Versions of one template are serialised by its key; only a draft row's content is ever written.
@Injectable()
export class MechanismTemplateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async create(
        ctx: RequestContext,
        content: TemplateContent,
        userId: number | null,
    ): Promise<string> {
        await this.assertDraft(ctx, content, false);
        const number = await this.numbering.next(ctx, 'mechanism-template');
        const [row] = await this.query<{ uuid: string }>(
            ctx,
            `INSERT INTO rebate_template (uuid, key, version, number, status, "createdByUserId", name, purpose, mechanics,
                    "documentKinds", "allowedRoles", "fieldRules", "controlLevel", compatibility, definition)
             VALUES (gen_random_uuid(), $1, 1, $2, 'draft', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING uuid`,
            [`template-${number}`, number, userId, ...this.values(content)],
        );
        return row.uuid;
    }

    async updateDraft(
        ctx: RequestContext,
        uuid: string,
        expectedRevision: number,
        input: TemplateContent,
    ): Promise<string> {
        return this.locked(ctx, uuid, async (txCtx, row) => {
            this.assertEditable(row, expectedRevision);
            const { scaleMethod } = rowContent(row);
            const next = { ...input, ...(scaleMethod && { scaleMethod }) };
            await this.assertDraft(txCtx, next, row.nameKey !== null);
            await this.query(
                txCtx,
                `UPDATE rebate_template SET name = $2, purpose = $3, mechanics = $4, "documentKinds" = $5, "allowedRoles" = $6,
                        "fieldRules" = $7, "controlLevel" = $8, compatibility = $9, definition = $10,
                        revision = revision + 1, "updatedAt" = now()
                  WHERE uuid = $1 AND status = 'draft'`,
                [uuid, ...this.values(next)],
            );
            return uuid;
        });
    }

    // The version published before it is retired: new documents take the newest one, existing ones keep theirs.
    async publish(
        ctx: RequestContext,
        uuid: string,
        expectedRevision: number,
        userId: number | null,
    ): Promise<string> {
        return this.locked(ctx, uuid, async (txCtx, row) => {
            this.assertEditable(row, expectedRevision);
            const issues = publishIssues(rowContent(row), row.nameKey !== null);
            if (issues.length > 0) throw new MechanismTemplateError('INVALID', issues);
            await this.query(
                txCtx,
                `UPDATE rebate_template SET status = 'retired', "retiredAt" = now(), "updatedAt" = now()
                  WHERE key = $1 AND status = 'published'`,
                [row.key],
            );
            await this.query(
                txCtx,
                `UPDATE rebate_template SET status = 'published', "publishedAt" = now(), "publishedByUserId" = $2,
                        "updatedAt" = now() WHERE uuid = $1 AND status = 'draft'`,
                [uuid, userId],
            );
            return uuid;
        });
    }

    async newVersion(ctx: RequestContext, uuid: string, userId: number | null): Promise<string> {
        return this.locked(ctx, uuid, async (txCtx, row) => {
            const [{ draft, latest }] = await this.query<{ draft: boolean; latest: number }>(
                txCtx,
                `SELECT bool_or(status = 'draft') AS draft, max(version) AS latest FROM rebate_template WHERE key = $1`,
                [row.key],
            );
            if (draft) throw new MechanismTemplateError('DRAFT_EXISTS');
            const [created] = await this.query<{ uuid: string }>(
                txCtx,
                `INSERT INTO rebate_template (uuid, key, version, number, "nameKey", status, "createdByUserId", name, purpose,
                        mechanics, "documentKinds", "allowedRoles", "fieldRules", "controlLevel", compatibility, definition)
                 SELECT gen_random_uuid(), key, $2, number, "nameKey", 'draft', $3, name, purpose, mechanics,
                        "documentKinds", "allowedRoles", "fieldRules", "controlLevel", compatibility, definition
                   FROM rebate_template WHERE uuid = $1 RETURNING uuid`,
                [uuid, latest + 1, userId],
            );
            return created.uuid;
        });
    }

    // Retires the whole template, an unpublished draft included, so no new document can take it.
    async retire(ctx: RequestContext, uuid: string): Promise<string> {
        return this.locked(ctx, uuid, async (txCtx, row) => {
            const live = await this.query(
                txCtx,
                `SELECT 1 AS one FROM rebate_template WHERE key = $1 AND status <> 'retired' LIMIT 1`,
                [row.key],
            );
            if (live.length === 0) throw new MechanismTemplateError('ALREADY_RETIRED');
            await this.query(
                txCtx,
                `UPDATE rebate_template SET status = 'retired', "retiredAt" = now(), "updatedAt" = now()
                  WHERE key = $1 AND status <> 'retired'`,
                [row.key],
            );
            return uuid;
        });
    }

    private async locked(
        ctx: RequestContext,
        uuid: string,
        work: (txCtx: RequestContext, row: TemplateRow) => Promise<string>,
    ): Promise<string> {
        const { key } = await this.load(ctx, uuid);
        return withAggregateLock(this.connection, ctx, `mechanism-template:${key}`, async txCtx =>
            work(txCtx, await this.load(txCtx, uuid)),
        );
    }

    private async load(ctx: RequestContext, uuid: string): Promise<TemplateRow> {
        const [row] = await this.query<TemplateRow>(
            ctx,
            `SELECT ${TEMPLATE_COLUMNS} FROM rebate_template WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new MechanismTemplateError('NOT_FOUND');
        return row;
    }

    private assertEditable(row: TemplateRow, expectedRevision: number): void {
        if (row.status !== 'draft') throw new MechanismTemplateError('NOT_DRAFT');
        if (row.revision !== expectedRevision) throw new MechanismTemplateError('STALE');
    }

    private async assertDraft(
        ctx: RequestContext,
        content: TemplateContent,
        builtIn: boolean,
    ): Promise<void> {
        const issues = draftIssues(content, builtIn);
        if (issues.length > 0) throw new MechanismTemplateError('INVALID', issues);
        if (content.allowedRoles.length === 0) return;
        const [{ found }] = await this.query<{ found: number }>(
            ctx,
            `SELECT count(DISTINCT code)::int AS found FROM role WHERE code = ANY($1::text[])`,
            [content.allowedRoles],
        );
        if (found !== new Set(content.allowedRoles).size) {
            throw new MechanismTemplateError('ROLE_UNKNOWN');
        }
    }

    private values(content: TemplateContent): unknown[] {
        return [
            content.name?.trim() || null,
            content.purpose?.trim() || null,
            JSON.stringify(content.mechanics),
            JSON.stringify(content.documentKinds),
            JSON.stringify(content.allowedRoles),
            JSON.stringify(content.fieldRules),
            content.controlLevel,
            content.compatibility,
            JSON.stringify(templateDefinition(content)),
        ];
    }

    private query<T>(ctx: RequestContext, sql: string, params: unknown[]): Promise<T[]> {
        return ctxQuery<T[]>(this.connection, ctx, sql, params);
    }
}
