import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import * as codes from './mechanism-template-codes';
import { TEMPLATE_COLUMNS, rowContent, type TemplateRow } from './mechanism-template-row';
import type { TemplateLadder } from './ladder-scale';
import type { FieldRule } from './mechanism-template.types';

export interface TemplateView extends Record<string, unknown> {
    uuid: string;
}

export interface PublishedTemplate {
    uuid: string;
    key: string;
    number: string | null;
    version: number;
    name: string | null;
    purpose: string | null;
    mechanics: string[];
    allowedRoles: string[];
    fieldRules: FieldRule[];
    ladder: TemplateLadder | null;
}

const view = (row: TemplateRow): TemplateView => ({
    ...row,
    ...rowContent(row),
});

// A caller without the settings right never sees a draft.
@Injectable()
export class MechanismTemplateReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    // One row per template: its newest version the caller may see.
    async list(ctx: RequestContext, withDrafts: boolean): Promise<TemplateView[]> {
        const rows = await ctxQueryBounded<TemplateRow & { publishedVersion: number | null }>(
            this.connection,
            ctx,
            `SELECT DISTINCT ON (t.key) ${TEMPLATE_COLUMNS},
                    (SELECT p.version FROM rebate_template p WHERE p.key = t.key AND p.status = 'published') AS "publishedVersion"
               FROM rebate_template t WHERE ($1 OR t.status <> 'draft') ORDER BY t.key, t.version DESC`,
            [withDrafts],
            500,
        );
        return rows.map(row => ({ ...view(row), publishedVersion: row.publishedVersion }));
    }

    async one(
        ctx: RequestContext,
        uuid: string,
        withDrafts: boolean,
    ): Promise<TemplateView | null> {
        const [row] = await ctxQuery<TemplateRow[]>(
            this.connection,
            ctx,
            `SELECT ${TEMPLATE_COLUMNS} FROM rebate_template WHERE uuid = $1 AND ($2 OR status <> 'draft') LIMIT 1`,
            [uuid, withDrafts],
        );
        if (!row) return null;
        const versions = await ctxQueryBounded<{ version: number; status: string }>(
            this.connection,
            ctx,
            `SELECT uuid, version, status, "publishedAt", "retiredAt" FROM rebate_template
              WHERE key = $1 AND ($2 OR status <> 'draft') ORDER BY version DESC`,
            [row.key, withDrafts],
            500,
        );
        const published = versions.find(v => v.status === 'published');
        return { ...view(row), versions, publishedVersion: published?.version ?? null };
    }

    // What documents of one kind may be made from: published versions only.
    async published(ctx: RequestContext, documentKind: string): Promise<PublishedTemplate[]> {
        const rows = await ctxQueryBounded<TemplateRow>(
            this.connection,
            ctx,
            `SELECT ${TEMPLATE_COLUMNS} FROM rebate_template
              WHERE status = 'published' AND "documentKinds" @> to_jsonb($1::text) ORDER BY key`,
            [documentKind],
            500,
        );
        return rows.map(row => {
            const content = rowContent(row);
            const { uuid, key, number, version } = row;
            const { name, purpose, mechanics, allowedRoles, fieldRules, ladder } = content;
            return {
                uuid,
                key,
                number,
                version,
                name,
                purpose,
                mechanics,
                allowedRoles,
                fieldRules,
                ladder: ladder ?? null,
            };
        });
    }

    async options(ctx: RequestContext): Promise<Record<string, unknown>> {
        const roles = await ctxQueryBounded<{ code: string; description: string }>(
            this.connection,
            ctx,
            `SELECT code, description FROM role WHERE code NOT LIKE '\\_\\_%' ORDER BY code`,
            [],
            500,
        );
        return {
            documentKinds: codes.DOCUMENT_KINDS,
            mechanics: codes.MECHANICS,
            documentMechanics: codes.DOCUMENT_KINDS.map(kind => ({
                documentKind: kind,
                mechanics: codes.DOCUMENT_MECHANICS[kind],
            })),
            fields: codes.TEMPLATE_FIELDS,
            presences: codes.PRESENCES,
            controlLevels: codes.CONTROL_LEVELS,
            compatibilities: codes.COMPATIBILITIES,
            metrics: codes.METRICS,
            calculatedMetrics: codes.CALCULATED_METRICS,
            intervals: codes.INTERVALS,
            goalKinds: codes.GOAL_KINDS,
            budgetPolicies: codes.BUDGET_POLICIES,
            joiningModes: codes.JOINING_MODES,
            roles,
        };
    }
}
