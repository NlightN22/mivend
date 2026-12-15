import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateProgramStatus } from './entities/rebate-program.entity';
import { termsFor, UNAPPROVABLE_METRICS } from './rebate-assortment';
import type { RebateApprovalOutcome } from './rebate-approval.service';
import { RebateProgramApprovalPort } from './rebate-program-approval.port';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import { programScope } from './rebate-program-scope';
import { RebateScopePort } from './rebate-scope-port';
import {
    canMoveProgram,
    validateProgram,
    type RebateProgramDraft,
} from './rebate-program-validate';
import { RebateProgramService } from './rebate-program.service';
import { termIssues } from './templates/document-terms';

export interface RebateProgramDecision {
    programUuid: string;
    version: number;
    outcome: RebateApprovalOutcome;
    // Version of the participant rules the approver saw.
    scopeVersion: number | null;
}

export type RebateProgramDecisionResult =
    | { applied: true; invalidated?: string }
    | { applied: false; reason: string };

interface ProgramRow extends RebateProgramDraft {
    version: number;
    status: RebateProgramStatus;
}

const DRAFT_SQL = `SELECT version, status, "templateUuid", currency, "periodFrom"::text AS "periodFrom",
        "periodTo"::text AS "periodTo", "settlementInterval", metric, scale,
        "limitPerParticipant"::float8 AS "limitPerParticipant", "limitProgram"::float8 AS "limitProgram",
        "goalKind", "goalAmount"::float8 AS "goalAmount", "basePeriodFrom"::text AS "basePeriodFrom",
        "basePeriodTo"::text AS "basePeriodTo", "zeroBaseAllowed", "budgetPolicy", assortment
    FROM rebate_program WHERE uuid = $1 LIMIT 1`;

// The only way a program leaves the draft: the request is queued and the status moves in one transaction.
@Injectable()
export class RebateProgramApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly programs: RebateProgramService,
        private readonly port: RebateProgramApprovalPort,
        private readonly accessScope: AccessScopeService,
        private readonly scopes: RebateScopePort,
    ) {}

    withProgramLock<T>(
        ctx: RequestContext,
        programUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, programLockKey(programUuid), work);
    }

    // The approval covers the participant rules, so they change only while the program is a draft.
    async rulesEditable(ctx: RequestContext, programUuid: string): Promise<boolean> {
        const [row] = await ctxQuery<Array<{ status: string }>>(
            this.connection,
            ctx,
            `SELECT status FROM rebate_program WHERE uuid = $1 LIMIT 1`,
            [programUuid],
        );
        return !row || row.status === 'draft';
    }

    async submit(ctx: RequestContext, programUuid: string): Promise<void> {
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) throw new RebateProgramError('NO_ERP_ID');
        await this.withProgramLock(ctx, programUuid, async txCtx => {
            const [row] = await ctxQuery<ProgramRow[]>(this.connection, txCtx, DRAFT_SQL, [
                programUuid,
            ]);
            if (!row) throw new RebateProgramError('NOT_FOUND');
            if (!canMoveProgram(row.status, 'approval')) {
                throw new RebateProgramError('BAD_TRANSITION');
            }
            if (UNAPPROVABLE_METRICS.has(row.metric)) {
                throw new RebateProgramError('ASSORTMENT_NOT_APPROVABLE');
            }
            const template = await this.programs.templateRules(txCtx, row.templateUuid);
            const issues = [
                ...validateProgram(row, template.rules),
                ...termIssues(row, termsFor(row.metric, template.terms)),
            ];
            if (issues.length > 0) throw new RebateProgramError('INVALID', issues);
            const scope = await programScope(this.connection, txCtx, programUuid);
            if (!scope) throw new RebateProgramError('SCOPE_MISSING');
            const participantsCount = await this.scopes.countPartners(txCtx, scope.uuid);
            if (participantsCount === null) throw new RebateProgramError('SCOPE_UNKNOWN');
            await this.port.enqueue(txCtx, { programUuid, initiatorErpId, participantsCount });
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program SET status = 'approval', "updatedAt" = now() WHERE uuid = $1`,
                [programUuid],
            );
        });
    }

    // A refused program returns to the draft as the next version, so its next filing is a new document version.
    async applyDecision(
        ctx: RequestContext,
        input: RebateProgramDecision,
    ): Promise<RebateProgramDecisionResult> {
        return this.withProgramLock(ctx, input.programUuid, async txCtx => {
            const [row] = await ctxQuery<Array<{ version: number; status: string }>>(
                this.connection,
                txCtx,
                `SELECT version, status FROM rebate_program WHERE uuid = $1 LIMIT 1`,
                [input.programUuid],
            );
            if (!row) return { applied: false, reason: 'The program does not exist' };
            if (row.version !== input.version) {
                return { applied: false, reason: 'The result is for another version' };
            }
            if (row.status !== 'approval') {
                return { applied: false, reason: `The program is already ${row.status}` };
            }
            const approved = input.outcome === 'approved';
            const scope = approved
                ? await programScope(this.connection, txCtx, input.programUuid)
                : null;
            const activate = approved && scope?.version === input.scopeVersion;
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program
                    SET status = $2::varchar, version = CASE WHEN $2::varchar = 'draft' THEN version + 1 ELSE version END,
                        "updatedAt" = now()
                  WHERE uuid = $1`,
                [input.programUuid, activate ? 'active' : 'draft'],
            );
            return approved && !activate
                ? { applied: true, invalidated: 'The participant rules changed after filing' }
                : { applied: true };
        });
    }
}
