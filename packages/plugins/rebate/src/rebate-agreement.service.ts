import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateAgreementStatus } from './entities/rebate-agreement.entity';
import { canTransition, isEditable } from './rebate-agreement-state';
import {
    validateDraft,
    type DraftIssue,
    type RebateAgreementDraft,
    type RebateTemplateRules,
} from './rebate-agreement-validate';
import { termsFor } from './rebate-assortment';
import { resolveAssortment, type AssortmentInput } from './rebate-assortment-items';
import { rebateLockKey } from './rebate-basis';
import { growthColumn } from './rebate-growth';
import { resolveGoal } from './rebate-fulfilment-snapshot';
import type { ScaleMethod } from './rebate-scale';
import { applyTerms, termIssues } from './templates/document-terms';
import type { FieldRule } from './templates/mechanism-template.types';
import { replacesAnother } from './rebate-supersede';
import { mayUseTemplate } from './templates/template-roles';

export class RebateAgreementError extends Error {
    constructor(
        readonly code:
            | 'NOT_FOUND'
            | 'TEMPLATE_UNAVAILABLE'
            | 'ROLE_NOT_ALLOWED'
            | 'PARTNER_NOT_FOUND'
            | 'NOT_EDITABLE'
            | 'STALE'
            | 'BAD_TRANSITION'
            | 'APPROVAL_UNAVAILABLE'
            | 'NO_ERP_ID'
            | 'OVERLAP'
            | 'NOT_PUBLISHABLE'
            | 'RECIPIENT_REQUIRED'
            | 'SCOPE_UNKNOWN'
            | 'RECIPIENT_NOT_OF_PARTNER'
            | 'COVERED_CONTRACTS_REQUIRED'
            | 'CONTRACT_NOT_OF_PARTNER'
            | 'SIGNED_DOCUMENT_REQUIRED'
            | 'INVALID',
        readonly issues: Array<DraftIssue | string> = [],
    ) {
        super(code);
    }
}

export interface SaveDraftInput extends Omit<RebateAgreementDraft, 'assortment'> {
    assortment?: AssortmentInput | null;
    uuid?: string | null;
    expectedVersion?: number | null;
}

interface TemplateRow {
    version: number;
    definition: RebateTemplateRules;
    allowedRoles: string[];
    fieldRules: FieldRule[];
}

interface StatusRow {
    uuid: string;
    version: number;
    status: RebateAgreementStatus;
}

// Only a draft is edited in place; every other change goes through a lifecycle transition or a new version.
@Injectable()
export class RebateAgreementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async saveDraft(
        ctx: RequestContext,
        raw: SaveDraftInput,
        userId: number | null,
    ): Promise<string> {
        const rules = await this.templateRules(ctx, raw.templateUuid);
        const terms = termsFor(raw.metric, rules.terms);
        const assortment = await resolveAssortment(this.connection, ctx, raw.assortment);
        const goal = await resolveGoal(this.connection, ctx, raw);
        const input = applyTerms(
            {
                ...raw,
                assortment: assortment.terms,
                goalSnapshotAmount: goal.snapshot,
                commitmentTerms: goal.terms,
            },
            terms,
        );
        const issues: DraftIssue[] = [
            ...validateDraft(input, rules.rules),
            ...termIssues(input, terms),
            ...goal.issues,
        ];
        if (assortment.unknown) issues.push('ASSORTMENT_ITEM_UNKNOWN');
        if (issues.length > 0) throw new RebateAgreementError('INVALID', issues);
        await this.assertPartner(ctx, input.partnerUuid);
        const scaleMethod = rules.rules.scaleMethod ?? 'whole-turnover';
        if (!input.uuid) return this.create(ctx, input, rules.version, scaleMethod, userId);
        return withAggregateLock(this.connection, ctx, rebateLockKey(input.uuid), async txCtx => {
            const row = await this.status(txCtx, input.uuid as string);
            if (!isEditable(row.status)) throw new RebateAgreementError('NOT_EDITABLE');
            if (input.expectedVersion != null && input.expectedVersion !== row.version) {
                throw new RebateAgreementError('STALE');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement SET "partnerUuid" = $2, "templateUuid" = $3, "templateVersion" = $4, currency = $5,
                        "periodFrom" = $6, "periodTo" = $7, "settlementInterval" = $8, metric = $9, scale = $10,
                        "limitAmount" = $11, "goalPartnerCommitmentUuid" = $12, "goalAmount" = $13, assortment = $14, growth = $15,
                        "belowFloorAllowed" = COALESCE($16, "belowFloorAllowed"), "goalSnapshotAmount" = $17, "scaleMethod" = $18, "commitmentTerms" = $19, "fundingOwnPercent" = $20, "fundingSupplierPercent" = $21, "updatedAt" = now()
                  WHERE uuid = $1`,
                [
                    input.uuid,
                    input.partnerUuid,
                    input.templateUuid,
                    rules.version,
                    input.currency,
                    input.periodFrom,
                    input.periodTo,
                    input.settlementInterval,
                    input.metric,
                    JSON.stringify(input.scale),
                    input.limitAmount,
                    input.goalPartnerCommitmentUuid,
                    input.goalAmount,
                    jsonOrNull(input.assortment),
                    growthColumn(input.growth),
                    input.belowFloorAllowed ?? null,
                    input.goalSnapshotAmount ?? null,
                    scaleMethod,
                    jsonOrNull(input.commitmentTerms),
                    input.fundingOwnPercent ?? null,
                    input.fundingSupplierPercent ?? null,
                ],
            );
            if (await replacesAnother(this.connection, txCtx, input.uuid as string)) {
                throw new RebateAgreementError('INVALID', ['VERSION_MISMATCH']);
            }
            return input.uuid as string;
        });
    }

    // Only a filed-and-approved agreement is shown to the client; a draft or one in approval never is.
    async setPublished(ctx: RequestContext, uuid: string, published: boolean): Promise<void> {
        await withAggregateLock(this.connection, ctx, rebateLockKey(uuid), async txCtx => {
            const row = await this.status(txCtx, uuid);
            if (published && !['active', 'suspended', 'ended'].includes(row.status)) {
                throw new RebateAgreementError('NOT_PUBLISHABLE');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement SET "publishedToClient" = $2, "updatedAt" = now() WHERE uuid = $1`,
                [uuid, published],
            );
        });
    }

    async transition(ctx: RequestContext, uuid: string, to: RebateAgreementStatus): Promise<void> {
        await withAggregateLock(this.connection, ctx, rebateLockKey(uuid), async txCtx => {
            const row = await this.status(txCtx, uuid);
            if (!canTransition(row.status, to)) throw new RebateAgreementError('BAD_TRANSITION');
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_agreement SET status = $2, "updatedAt" = now() WHERE uuid = $1`,
                [uuid, to],
            );
        });
    }

    private async create(
        ctx: RequestContext,
        input: RebateAgreementDraft,
        templateVersion: number,
        scaleMethod: ScaleMethod,
        userId: number | null,
    ): Promise<string> {
        const number = await this.numbering.next(ctx, 'rebate-agreement');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", "templateUuid", "templateVersion", currency, "periodFrom",
                    "periodTo", "settlementInterval", metric, scale, "limitAmount", "goalPartnerCommitmentUuid", "goalAmount", "createdByUserId", assortment, growth, "belowFloorAllowed", "goalSnapshotAmount", "scaleMethod", "commitmentTerms", "fundingOwnPercent", "fundingSupplierPercent")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING uuid`,
            [
                number,
                input.partnerUuid,
                input.templateUuid,
                templateVersion,
                input.currency,
                input.periodFrom,
                input.periodTo,
                input.settlementInterval,
                input.metric,
                JSON.stringify(input.scale),
                input.limitAmount,
                input.goalPartnerCommitmentUuid,
                input.goalAmount,
                userId,
                jsonOrNull(input.assortment),
                growthColumn(input.growth),
                input.belowFloorAllowed ?? false,
                input.goalSnapshotAmount ?? null,
                scaleMethod,
                jsonOrNull(input.commitmentTerms),
                input.fundingOwnPercent ?? null,
                input.fundingSupplierPercent ?? null,
            ],
        );
        return row.uuid;
    }

    private async status(ctx: RequestContext, uuid: string): Promise<StatusRow> {
        const [row] = await ctxQuery<StatusRow[]>(
            this.connection,
            ctx,
            `SELECT uuid, version, status FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new RebateAgreementError('NOT_FOUND');
        return row;
    }

    private async assertPartner(ctx: RequestContext, partnerUuid: string): Promise<void> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM partner WHERE uuid = $1 LIMIT 1`,
            [partnerUuid],
        );
        if (rows.length === 0) throw new RebateAgreementError('PARTNER_NOT_FOUND');
    }

    async templateRules(
        ctx: RequestContext,
        templateUuid: string,
    ): Promise<{ rules: RebateTemplateRules; version: number; terms: FieldRule[] }> {
        const [row] = await ctxQuery<TemplateRow[]>(
            this.connection,
            ctx,
            `SELECT version, definition, "allowedRoles", "fieldRules" FROM rebate_template
              WHERE uuid = $1 AND status = 'published' LIMIT 1`,
            [templateUuid],
        );
        if (!row || (row.definition.kind ?? 'agreement') !== 'agreement') {
            throw new RebateAgreementError('TEMPLATE_UNAVAILABLE');
        }
        if (!(await mayUseTemplate(this.connection, ctx, row.allowedRoles))) {
            throw new RebateAgreementError('ROLE_NOT_ALLOWED');
        }
        return { rules: row.definition, version: row.version, terms: row.fieldRules };
    }
}

const jsonOrNull = (value: unknown): string | null => (value ? JSON.stringify(value) : null);
