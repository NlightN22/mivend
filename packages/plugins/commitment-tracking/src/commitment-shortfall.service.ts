import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { localIsoDay, type CommitmentSubject } from '@mivend/plugin-counterparty';
import { NotificationSender } from '@mivend/plugin-notification';
import { withAggregateLock } from 'shared';

import { nextCandidates, type Candidate } from './commitment-candidates.query';
import {
    evaluate,
    needsClientReminder,
    needsManagerReminder,
    repeatDue,
    type Evaluation,
} from './commitment-evaluation';
import { CommitmentFactStore, type FactStamps } from './commitment-fact.store';
import {
    CommitmentFiguresService,
    periodOf,
    type CommitmentFigures,
} from './commitment-figures.service';
import { COMMITMENT_NOTIFICATION_TYPES, loggerCtx, noticeMessage } from './commitment-notices';
import { CommitmentRecipientsService } from './commitment-recipients.service';

const BATCH = 100;

export interface ShortfallResult {
    evaluated: number;
    unread: number;
    reminded: number;
    decisionNotices: number;
}

export const commitmentLockKey = (commitmentId: number): string =>
    `commitment-fact:${commitmentId}`;

// Daily judgement of every live commitment; reminders repeat at most every 14 days, nothing is cancelled.
@Injectable()
export class CommitmentShortfallService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly figures: CommitmentFiguresService,
        private readonly facts: CommitmentFactStore,
        private readonly recipients: CommitmentRecipientsService,
        private readonly sender: NotificationSender,
    ) {}

    async run(ctx: RequestContext, now = new Date()): Promise<ShortfallResult> {
        const today = localIsoDay(now);
        const result: ShortfallResult = {
            evaluated: 0,
            unread: 0,
            reminded: 0,
            decisionNotices: 0,
        };
        let afterId = 0;
        for (;;) {
            const batch = await nextCandidates(this.connection, ctx, today, afterId, BATCH);
            if (batch.length === 0) return result;
            afterId = Number(batch[batch.length - 1].commitment.id);
            await this.processBatch(ctx, batch, today, now, result);
            if (batch.length < BATCH) return result;
        }
    }

    private async processBatch(
        ctx: RequestContext,
        batch: Candidate[],
        today: string,
        now: Date,
        result: ShortfallResult,
    ): Promise<void> {
        const subjects: CommitmentSubject[] = batch.map(c => ({
            commitment: c.commitment,
            contract: c.contract,
            counterpartyErpId: c.counterparty.erpId ?? null,
        }));
        const read = await this.figures.read(ctx, subjects, today, now);
        if (read.kind === 'unread') {
            await this.facts.markUnread(
                ctx,
                batch.map(c => Number(c.commitment.id)),
                read.state,
                now,
            );
            result.unread += batch.length;
            return;
        }
        for (const [index, candidate] of batch.entries()) {
            const own = read.figures.get(Number(candidate.commitment.id));
            if (!own) {
                await this.facts.markUnread(
                    ctx,
                    [Number(candidate.commitment.id)],
                    'UNAVAILABLE',
                    now,
                );
                result.unread += 1;
                continue;
            }
            const period = periodOf(subjects[index]);
            const evaluation = evaluate({
                target: Number(candidate.commitment.target),
                consumed: own.consumed,
                tailConsumed: own.tailConsumed,
                ...period,
                today,
            });
            const sent = await this.apply(ctx, candidate, evaluation, own, now);
            result.evaluated += 1;
            result.reminded += sent.reminded;
            result.decisionNotices += sent.decision;
        }
    }

    // Under the commitment lock the stamps are read again, so two parallel runs send one reminder.
    private apply(
        ctx: RequestContext,
        { commitment, counterparty }: Candidate,
        evaluation: Evaluation,
        figures: CommitmentFigures,
        now: Date,
    ): Promise<{ reminded: number; decision: number }> {
        const id = Number(commitment.id);
        return withAggregateLock(this.connection, ctx, commitmentLockKey(id), async txCtx => {
            const stamps = await this.facts.lockStamps(txCtx, id);
            const next: FactStamps = { ...stamps };
            const remind =
                needsManagerReminder(evaluation.level) && repeatDue(stamps.lastReminderAt, now);
            const decide =
                evaluation.unreachable &&
                !stamps.decisionResolution &&
                repeatDue(stamps.lastDecisionNoticeAt, now);
            let reminded = 0;
            let decision = 0;
            if (remind || decide) {
                const managers = await this.recipients.managers(txCtx, counterparty);
                const note = {
                    sourceId: `${commitment.number}:${localIsoDay(now)}`,
                    message: noticeMessage(
                        commitment.number,
                        evaluation.ratio ?? 0,
                        counterparty.name ?? '',
                    ),
                };
                if (remind) {
                    const clients = needsClientReminder(evaluation.level)
                        ? await this.recipients.clients(txCtx, Number(counterparty.id))
                        : [];
                    reminded += await this.notify(
                        txCtx,
                        managers,
                        'administrator',
                        'managerShortfall',
                        'warning',
                        note,
                    );
                    reminded += await this.notify(
                        txCtx,
                        clients,
                        'customer',
                        'clientShortfall',
                        'warning',
                        note,
                    );
                    if (reminded > 0) next.lastReminderAt = now;
                }
                if (decide) {
                    decision = await this.notify(
                        txCtx,
                        managers,
                        'administrator',
                        'managerDecision',
                        'error',
                        note,
                    );
                    if (decision > 0) next.lastDecisionNoticeAt = now;
                }
            }
            await this.facts.write(txCtx, id, evaluation, figures, now, next);
            if (reminded + decision > 0) {
                Logger.verbose(
                    `Commitment ${commitment.number}: ${reminded} reminder(s), ${decision} decision notice(s)`,
                    loggerCtx,
                );
            }
            return { reminded, decision };
        });
    }

    private async notify(
        ctx: RequestContext,
        recipientIds: string[],
        recipientType: 'administrator' | 'customer',
        type: keyof typeof COMMITMENT_NOTIFICATION_TYPES,
        kind: 'warning' | 'error',
        note: { sourceId: string; message: string },
    ): Promise<number> {
        let sent = 0;
        for (const recipientId of recipientIds) {
            const stored = await this.sender.send(ctx, {
                recipientType,
                recipientId,
                kind,
                sourceType: COMMITMENT_NOTIFICATION_TYPES[type],
                title: NOTICE_TITLES[type],
                ...note,
            });
            if (stored) sent += 1;
        }
        return sent;
    }
}

const NOTICE_TITLES: Record<keyof typeof COMMITMENT_NOTIFICATION_TYPES, string> = {
    managerShortfall: 'Contract commitment is behind plan',
    clientShortfall: 'Contract commitment is behind plan',
    managerDecision: 'Contract commitment looks unreachable: decide its fate',
};
