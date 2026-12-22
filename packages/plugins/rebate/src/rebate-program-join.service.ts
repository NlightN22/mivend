import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateProgramStatus } from './entities/rebate-program.entity';
import { validDay } from './rebate-agreement-validate';
import { isVisibleToClient, partnerManagerErpId, reapplyAfter } from './rebate-client-application';
import { goalIsAmbiguous, snapshotGoalCommitment } from './rebate-goal';
import { RebateFactPort } from './rebate-fact-source';
import { RebateParticipationApprovalPort } from './rebate-participation-approval.port';
import {
    currentParticipation,
    saveParticipation,
    type ParticipationState,
    type RejoinValues,
} from './rebate-participation-row';
import { overlappingRebate } from './rebate-live-overlap';
import { keepRecipient } from './rebate-recipient';
import { RebateScopePort } from './rebate-scope-port';
import { programLockKey, RebateProgramError } from './rebate-program-error';
import { programScope } from './rebate-program-scope';
import { goalKindIssues, validateJoin } from './rebate-program-validate';
import { scopeOwnerOf } from './rebate-turnover-filter';
import { VOLUME_METRIC } from './rebate-volume';

export interface JoinInput {
    programUuid: string;
    partnerUuid: string;
    goalAmount: number | null;
    goalPartnerCommitmentUuid?: string | null;
    baseAmount: number | null;
    // Read on a rejoin and on a client's application, shown to the approvers.
    comment?: string | null;
}

interface ProgramRow {
    currency: string;
    version: number;
    status: RebateProgramStatus;
    periodFrom: string;
    periodTo: string;
    goalKind: string;
    metric: string;
    goalAmount: string | null;
    joiningModes: string[] | null;
    basePeriodFrom: string | null;
    basePeriodTo: string | null;
    zeroBaseAllowed: boolean;
    requiresAcceptance: boolean;
}

const MODE = 'manager';

// 'client' is a portal application, joining or rejoining: the approvals service decides it.
export type JoinChannel = 'manager' | 'client' | 'automatic';

// Progress is not restored: the turnover of a rejoin counts from today, past the earlier exit.
function rejoinOf(
    existing: ParticipationState,
    program: ProgramRow,
    comment: string | null | undefined,
    channel: JoinChannel,
): RejoinValues {
    const declined = existing.status === 'declined';
    if (channel === 'client' && declined && reapplyAfter(existing.updatedAt) > new Date()) {
        throw new RebateProgramError('REAPPLY_TOO_SOON');
    }
    const previousExitDate = declined ? existing.previousExitDate : existing.exitedOn;
    const today = new Date().toISOString().slice(0, 10);
    const countedFrom = today > program.periodFrom ? today : program.periodFrom;
    // A declined first application has no exit date to wait behind.
    if ((!declined && !previousExitDate) || (previousExitDate && countedFrom <= previousExitDate)) {
        throw new RebateProgramError('REJOIN_TOO_EARLY');
    }
    if ((comment?.length ?? 0) > 2000) {
        throw new RebateProgramError('INVALID', ['COMMENT_TOO_LONG']);
    }
    const attempt = declined ? existing.attempt + 1 : 1;
    return { countedFrom, previousExitDate, attempt, comment: comment?.trim() || null };
}

// A client's first joining is filed for approval as well, with no earlier exit date.
function firstOf(program: ProgramRow, comment: string | null | undefined): RejoinValues {
    const today = new Date().toISOString().slice(0, 10);
    if ((comment?.length ?? 0) > 2000) {
        throw new RebateProgramError('INVALID', ['COMMENT_TOO_LONG']);
    }
    return {
        countedFrom: today > program.periodFrom ? today : program.periodFrom,
        previousExitDate: null,
        attempt: 1,
        comment: comment?.trim() || null,
    };
}

// Joining and exit are serialized with the status of the program under one lock; a repeat join returns the same row,
// and joining again after an exit files a new participation for approval.
@Injectable()
export class RebateProgramJoinService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: RebateScopePort,
        private readonly facts: RebateFactPort,
        private readonly approval: RebateParticipationApprovalPort,
        private readonly accessScope: AccessScopeService,
        private readonly hierarchy: ReportingHierarchyService,
    ) {}

    async join(
        ctx: RequestContext,
        input: JoinInput,
        userId: number | null,
        channel: JoinChannel = 'manager',
    ): Promise<string> {
        const issues = validateJoin(input.goalAmount, input.baseAmount);
        if (goalIsAmbiguous(input.goalPartnerCommitmentUuid, input.goalAmount)) {
            issues.push('GOAL_AMBIGUOUS');
        }
        if (issues.length > 0) throw new RebateProgramError('INVALID', issues);
        const partnerId = await this.partnerId(ctx, input.partnerUuid);
        const initiatorErpId =
            channel === 'client'
                ? await partnerManagerErpId(this.connection, ctx, input.partnerUuid, this.hierarchy)
                : await this.accessScope.getActorErpId(ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            `rebate-partner:${input.partnerUuid}`,
            partnerCtx =>
                this.joinLocked(partnerCtx, input, partnerId, userId, initiatorErpId, channel),
        );
    }

    private joinLocked(
        ctx: RequestContext,
        input: JoinInput,
        partnerId: number,
        userId: number | null,
        initiatorErpId: string | null | undefined,
        channel: JoinChannel,
    ): Promise<string> {
        return withAggregateLock(
            this.connection,
            ctx,
            programLockKey(input.programUuid),
            async txCtx => {
                const program = await this.program(txCtx, input.programUuid);
                let existing = await currentParticipation(
                    this.connection,
                    txCtx,
                    input.programUuid,
                    input.partnerUuid,
                );
                if (channel === 'client') {
                    const visible = (row: string | null): Promise<boolean> =>
                        isVisibleToClient(this.connection, txCtx, input.programUuid, row);
                    if (!(await visible(null))) throw new RebateProgramError('NOT_FOUND');
                    if (existing && !(await visible(existing.uuid))) {
                        // An internal exit is history the client does not know: for it this is a first joining.
                        if (existing.status !== 'exited') throw new RebateProgramError('NOT_FOUND');
                        existing = undefined;
                    }
                }
                // Whoever has a row, an exited or declined one included, is never joined automatically again.
                if (
                    existing?.status === 'joined' ||
                    existing?.status === 'approval' ||
                    (existing && channel === 'automatic')
                ) {
                    return existing.uuid;
                }
                if (program.status !== 'active') throw new RebateProgramError('PROGRAM_NOT_ACTIVE');
                if (program.periodTo < new Date().toISOString().slice(0, 10)) {
                    throw new RebateProgramError('PROGRAM_ENDED');
                }
                await this.assertInsideScope(txCtx, input.programUuid, partnerId);
                const mode = channel === 'automatic' ? 'automatic' : MODE;
                if (!(program.joiningModes ?? []).includes(mode)) {
                    throw new RebateProgramError('JOINING_MODE_NOT_ALLOWED');
                }
                // A contractual acceptance and a goal of the partner's own are never replaced by automatic joining.
                if (
                    channel === 'automatic' &&
                    (program.requiresAcceptance || program.goalKind !== 'threshold')
                ) {
                    throw new RebateProgramError('JOINING_MODE_NOT_ALLOWED');
                }
                const goalIssues = goalKindIssues(
                    program.goalKind,
                    input.goalAmount,
                    input.goalPartnerCommitmentUuid,
                );
                const goalGiven = input.goalAmount !== null || !!input.goalPartnerCommitmentUuid;
                if (program.metric === VOLUME_METRIC && goalGiven) {
                    goalIssues.push('VOLUME_GOAL_NOT_ALLOWED');
                }
                if (goalIssues.length > 0) throw new RebateProgramError('INVALID', goalIssues);
                const rejoin = existing
                    ? rejoinOf(existing, program, input.comment, channel)
                    : channel === 'client'
                      ? firstOf(program, input.comment)
                      : null;
                if (rejoin && !initiatorErpId) throw new RebateProgramError('NO_ERP_ID');
                const clash = await overlappingRebate(this.connection, txCtx, this.facts, {
                    owner: { kind: 'program', uuid: input.programUuid },
                    partnerUuid: input.partnerUuid,
                    periodFrom: program.periodFrom,
                    periodTo: program.periodTo,
                });
                if (clash) throw new RebateProgramError('OVERLAP', [clash]);
                const base = await this.baseOf(txCtx, input, program);
                const linked = await snapshotGoalCommitment(
                    this.connection,
                    txCtx,
                    input.goalPartnerCommitmentUuid,
                    { ...program, partnerUuid: input.partnerUuid },
                );
                if (linked.issues.length > 0)
                    throw new RebateProgramError('INVALID', linked.issues);
                const goal =
                    linked.snapshot ??
                    input.goalAmount ??
                    (program.goalAmount === null ? null : Number(program.goalAmount));
                const uuid = await saveParticipation(
                    this.connection,
                    txCtx,
                    {
                        programUuid: input.programUuid,
                        programVersion: program.version,
                        partnerUuid: input.partnerUuid,
                        baseAmount: base,
                        goalAmount: goal,
                        joinedByUserId: userId,
                        goalPartnerCommitmentUuid: input.goalPartnerCommitmentUuid ?? null,
                        joiningMode: channel,
                    },
                    rejoin,
                );
                await keepRecipient(
                    this.connection,
                    txCtx,
                    'rebate_program_participation',
                    uuid,
                    input.partnerUuid,
                );
                if (rejoin) {
                    await this.approval.enqueue(txCtx, {
                        participationUuid: uuid,
                        initiatorErpId: initiatorErpId as string,
                    });
                }
                return uuid;
            },
        );
    }

    async exit(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
        exitDate: string | null,
    ): Promise<void> {
        if (exitDate !== null && !validDay(exitDate))
            throw new RebateProgramError('INVALID', ['EXIT_DATE_INVALID']);
        await withAggregateLock(this.connection, ctx, programLockKey(programUuid), async txCtx => {
            const program = await this.program(txCtx, programUuid);
            const row = await currentParticipation(
                this.connection,
                txCtx,
                programUuid,
                partnerUuid,
            );
            if (row?.status === 'exited') return;
            // A pending rejoin is withdrawn: it can be filed again and a late decision finds nothing to do.
            if (row?.status === 'approval') {
                await ctxQuery(
                    this.connection,
                    txCtx,
                    `UPDATE rebate_program_participation SET status = 'declined', "updatedAt" = now()
                      WHERE uuid = $1 AND status = 'approval'`,
                    [row.uuid],
                );
                await this.approval.withdraw(txCtx, row.uuid);
                return;
            }
            if (row?.status !== 'joined') throw new RebateProgramError('NOT_JOINED');
            if (exitDate !== null && (exitDate < row.joinedOn || exitDate > program.periodTo)) {
                throw new RebateProgramError('INVALID', ['EXIT_DATE_OUT_OF_RANGE']);
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program_participation SET status = 'exited', "exitedOn" = COALESCE($3::date, LEAST(current_date, $4::date)), "updatedAt" = now()
                  WHERE "programUuid" = $1 AND "partnerUuid" = $2 AND status = 'joined'`,
                [programUuid, partnerUuid, exitDate, program.periodTo],
            );
        });
    }

    // With a base period the base is the fact over it, fixed at joining; a typed figure only without one.
    private async baseOf(
        ctx: RequestContext,
        input: JoinInput,
        program: ProgramRow,
    ): Promise<number | null> {
        const { basePeriodFrom: from, basePeriodTo: to } = program;
        if (!from || !to) return input.baseAmount;
        if (input.baseAmount !== null) throw new RebateProgramError('INVALID', ['BASE_FROM_FACT']);
        const turnover = await this.facts.turnover(
            ctx,
            input.partnerUuid,
            program.currency,
            from,
            to,
            scopeOwnerOf({ uuid: input.programUuid, programUuid: input.programUuid }),
        );
        if (!turnover) throw new RebateProgramError('INVALID', ['BASE_UNKNOWN']);
        if (turnover.amount <= 0 && !program.zeroBaseAllowed) {
            throw new RebateProgramError('INVALID', ['ZERO_BASE_NOT_ALLOWED']);
        }
        return Math.max(0, Math.round(turnover.amount));
    }

    private async assertInsideScope(
        ctx: RequestContext,
        programUuid: string,
        partnerId: number,
    ): Promise<void> {
        const scopeUuid = (await programScope(this.connection, ctx, programUuid))?.uuid;
        if (!scopeUuid) throw new RebateProgramError('SCOPE_MISSING');
        const result = await this.scopes.evaluatePartner(ctx, scopeUuid, partnerId);
        if (result === 'matched') return;
        throw new RebateProgramError(result === 'not_matched' ? 'OUT_OF_SCOPE' : 'SCOPE_UNKNOWN');
    }

    private async partnerId(ctx: RequestContext, partnerUuid: string): Promise<number> {
        const [row] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM partner WHERE uuid = $1 LIMIT 1`,
            [partnerUuid],
        );
        if (!row) throw new RebateProgramError('PARTNER_NOT_FOUND');
        return row.id;
    }

    private async program(ctx: RequestContext, uuid: string): Promise<ProgramRow> {
        const [row] = await ctxQuery<ProgramRow[]>(
            this.connection,
            ctx,
            `SELECT p.currency, p.version, p.status, p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo", p.metric, p."goalKind", p."goalAmount"::text AS "goalAmount", p."basePeriodFrom"::text AS "basePeriodFrom", p."basePeriodTo"::text AS "basePeriodTo", p."zeroBaseAllowed", p."requiresAcceptance", t.definition -> 'joiningModes' AS "joiningModes"
               FROM rebate_program p LEFT JOIN rebate_template t ON t.uuid = p."templateUuid" WHERE p.uuid = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) throw new RebateProgramError('NOT_FOUND');
        return row;
    }
}
