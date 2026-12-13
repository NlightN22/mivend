import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateProgramStatus } from './entities/rebate-program.entity';
import type { RebateTemplateRules } from './rebate-agreement-validate';
import { programScopeUuid } from './rebate-program-scope';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import {
    canMoveProgram,
    validateProgram,
    type RebateProgramDraft,
} from './rebate-program-validate';

export interface SaveProgramInput extends RebateProgramDraft {
    uuid?: string | null;
    expectedVersion?: number | null;
}

interface StatusRow {
    version: number;
    status: RebateProgramStatus;
}

// Only a draft is edited in place; the Work approval kind for activation comes later (docs/rebate.md).
@Injectable()
export class RebateProgramService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async saveDraft(
        ctx: RequestContext,
        input: SaveProgramInput,
        userId: number | null,
    ): Promise<string> {
        const template = await this.templateRules(ctx, input.templateUuid);
        const issues = validateProgram(input, template.rules);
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
                        "basePeriodTo" = $15, "zeroBaseAllowed" = $16, "budgetPolicy" = $17, "updatedAt" = now()
                  WHERE uuid = $1`,
                [uuid, ...this.columns(input, template.version)],
            );
            return uuid;
        });
    }

    // Activating a draft is a decision on commercial terms: only the approvals service decides it (activateApproved).
    async transition(ctx: RequestContext, uuid: string, to: RebateProgramStatus): Promise<void> {
        await this.move(ctx, uuid, to, false);
    }

    // Called only by the result of the approval of the program; not reachable from the API.
    async activateApproved(ctx: RequestContext, uuid: string): Promise<void> {
        await this.move(ctx, uuid, 'active', true);
    }

    private async move(
        ctx: RequestContext,
        uuid: string,
        to: RebateProgramStatus,
        approved: boolean,
    ): Promise<void> {
        await withAggregateLock(this.connection, ctx, programLockKey(uuid), async txCtx => {
            const row = await this.status(txCtx, uuid);
            if (!canMoveProgram(row.status, to)) throw new RebateProgramError('BAD_TRANSITION');
            if (to === 'active' && row.status === 'draft') {
                if (!approved) throw new RebateProgramError('ACTIVATION_NEEDS_APPROVAL');
                await this.assertScope(txCtx, uuid);
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program SET status = $2, "updatedAt" = now() WHERE uuid = $1`,
                [uuid, to],
            );
        });
    }

    private columns(input: SaveProgramInput, templateVersion: number): unknown[] {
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
        ];
    }

    private async create(
        ctx: RequestContext,
        input: SaveProgramInput,
        templateVersion: number,
        userId: number | null,
    ): Promise<string> {
        const number = await this.numbering.next(ctx, 'rebate-program');
        const [row] = await ctxQuery<Array<{ uuid: string }>>(
            this.connection,
            ctx,
            `INSERT INTO rebate_program (uuid, number, "templateUuid", "templateVersion", currency, "periodFrom", "periodTo",
                    "settlementInterval", metric, scale, "limitPerParticipant", "limitProgram", "goalKind", "goalAmount",
                    "basePeriodFrom", "basePeriodTo", "zeroBaseAllowed", "budgetPolicy", "createdByUserId")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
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

    private async assertScope(ctx: RequestContext, uuid: string): Promise<void> {
        if (!(await programScopeUuid(this.connection, ctx, uuid))) {
            throw new RebateProgramError('SCOPE_MISSING');
        }
    }

    private async templateRules(
        ctx: RequestContext,
        templateUuid: string,
    ): Promise<{ rules: RebateTemplateRules; version: number }> {
        const [row] = await ctxQuery<Array<{ version: number; definition: RebateTemplateRules }>>(
            this.connection,
            ctx,
            `SELECT version, definition FROM rebate_template WHERE uuid = $1 AND status = 'published' LIMIT 1`,
            [templateUuid],
        );
        if (!row || row.definition.kind !== 'program') {
            throw new RebateProgramError('TEMPLATE_UNAVAILABLE');
        }
        return { rules: row.definition, version: row.version };
    }
}
