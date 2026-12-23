import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateProgramStatus } from './entities/rebate-program.entity';
import type { RebateTemplateRules } from './rebate-agreement-validate';
import { applyTerms, termIssues } from './templates/document-terms';
import type { FieldRule } from './templates/mechanism-template.types';
import { mayUseTemplate } from './templates/template-roles';
import { termsFor } from './rebate-assortment';
import { growthColumn } from './rebate-growth';
import { resolveAssortment, type AssortmentInput } from './rebate-assortment-items';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import {
    canMoveProgram,
    validateProgram,
    type RebateProgramDraft,
} from './rebate-program-validate';

export interface SaveProgramInput extends Omit<RebateProgramDraft, 'assortment'> {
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
    version: number;
    status: RebateProgramStatus;
}

// Only a draft is edited in place; it leaves the draft only through RebateProgramApprovalService.
@Injectable()
export class RebateProgramService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async saveDraft(
        ctx: RequestContext,
        raw: SaveProgramInput,
        userId: number | null,
    ): Promise<string> {
        const template = await this.templateRules(ctx, raw.templateUuid);
        const terms = termsFor(raw.metric, template.terms);
        const assortment = await resolveAssortment(this.connection, ctx, raw.assortment);
        const input = applyTerms({ ...raw, assortment: assortment.terms }, terms);
        const issues: string[] = [
            ...validateProgram(input, template.rules),
            ...termIssues(input, terms),
        ];
        if (assortment.unknown) issues.push('ASSORTMENT_ITEM_UNKNOWN');
        if (issues.length > 0) throw new RebateProgramError('INVALID', issues);
        if (!input.uuid) return this.create(ctx, input, template.version, userId);
        const uuid = input.uuid;
        return withAggregateLock(this.connection, ctx, programLockKey(uuid), async txCtx => {
            const row = await this.status(txCtx, uuid);
            if (row.status !== 'draft') throw new RebateProgramError('NOT_EDITABLE');
            if (input.expectedVersion != null && input.expectedVersion !== row.version) {
                throw new RebateProgramError('STALE');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program SET "templateUuid" = $2, "templateVersion" = $3, currency = $4, "periodFrom" = $5,
                        "periodTo" = $6, "settlementInterval" = $7, metric = $8, scale = $9, "limitPerParticipant" = $10,
                        "limitProgram" = $11, "goalKind" = $12, "goalAmount" = $13, "basePeriodFrom" = $14,
                        "basePeriodTo" = $15, "zeroBaseAllowed" = $16, "budgetPolicy" = $17, assortment = $18, "requiresAcceptance" = $19, growth = $20, "belowFloorAllowed" = $21, "fundingOwnPercent" = $22, "fundingSupplierPercent" = $23, "updatedAt" = now()
                  WHERE uuid = $1`,
                [uuid, ...this.columns(input, template.version)],
            );
            return uuid;
        });
    }

    async transition(ctx: RequestContext, uuid: string, to: 'suspended' | 'ended'): Promise<void> {
        await this.move(ctx, uuid, to);
    }

    // An already approved program runs again; no other status reaches 'active' from here.
    async resume(ctx: RequestContext, uuid: string): Promise<void> {
        await this.move(ctx, uuid, 'active');
    }

    private async move(
        ctx: RequestContext,
        uuid: string,
        to: 'active' | 'suspended' | 'ended',
    ): Promise<void> {
        await withAggregateLock(this.connection, ctx, programLockKey(uuid), async txCtx => {
            const row = await this.status(txCtx, uuid);
            const resumable = to !== 'active' || row.status === 'suspended';
            if (!resumable || !canMoveProgram(row.status, to)) {
                throw new RebateProgramError('BAD_TRANSITION');
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program SET status = $2, "updatedAt" = now() WHERE uuid = $1`,
                [uuid, to],
            );
        });
    }

    private columns(input: RebateProgramDraft, templateVersion: number): unknown[] {
        return [
            input.templateUuid,
            templateVersion,
            input.currency,
            input.periodFrom,
            input.periodTo,
            input.settlementInterval,
            input.metric,
            JSON.stringify(input.scale),
            input.limitPerParticipant,
            input.limitProgram,
            input.goalKind,
            input.goalAmount,
            input.basePeriodFrom,
            input.basePeriodTo,
            input.zeroBaseAllowed,
            input.budgetPolicy,
            input.assortment ? JSON.stringify(input.assortment) : null,
            input.requiresAcceptance ?? false,
            growthColumn(input.growth),
            input.belowFloorAllowed ?? false,
            input.fundingOwnPercent ?? null,
            input.fundingSupplierPercent ?? null,
        ];
    }

    private async create(
        ctx: RequestContext,
        input: RebateProgramDraft,
        templateVersion: number,
        userId: number | null,
    ): Promise<string> {
        const number = await this.numbering.next(ctx, 'rebate-program');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_program (uuid, number, "templateUuid", "templateVersion", currency, "periodFrom", "periodTo",
                    "settlementInterval", metric, scale, "limitPerParticipant", "limitProgram", "goalKind", "goalAmount",
                    "basePeriodFrom", "basePeriodTo", "zeroBaseAllowed", "budgetPolicy", assortment, "requiresAcceptance", growth, "belowFloorAllowed", "fundingOwnPercent", "fundingSupplierPercent", "createdByUserId")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
             RETURNING uuid`,
            [number, ...this.columns(input, templateVersion), userId],
        );
        return row.uuid;
    }

    private async status(ctx: RequestContext, uuid: string): Promise<StatusRow> {
        const [row] = await ctxQuery<StatusRow[]>(
            this.connection,
            ctx,
            `SELECT version, status FROM rebate_program WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new RebateProgramError('NOT_FOUND');
        return row;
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
        if (!row || row.definition.kind !== 'program') {
            throw new RebateProgramError('TEMPLATE_UNAVAILABLE');
        }
        if (!(await mayUseTemplate(this.connection, ctx, row.allowedRoles))) {
            throw new RebateProgramError('ROLE_NOT_ALLOWED');
        }
        return { rules: row.definition, version: row.version, terms: row.fieldRules };
    }
}
