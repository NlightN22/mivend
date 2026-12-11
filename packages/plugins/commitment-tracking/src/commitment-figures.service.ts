import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    consumptionRequestOf,
    ContractCommitmentConsumptionService,
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type CommitmentSubject,
} from '@mivend/plugin-counterparty';

import { loggerCtx } from './commitment-notices';
import { snapshotStale, tailWindow, usesTail, daysInPeriod } from './commitment-evaluation';

export interface CommitmentFigures {
    consumed: number;
    tailConsumed: number | null;
}

export type FiguresOutcome =
    | { kind: 'ok'; figures: Map<number, CommitmentFigures> }
    | { kind: 'unread'; state: 'UNAVAILABLE' | 'STALE' };

const tailKey = (subject: CommitmentSubject): string => `${subject.commitment.uuid}:tail`;

function tailSum(
    subject: CommitmentSubject,
    rows: Array<{ currency: string; quantity: string; amount: string }>,
): number {
    const { commitment, contract } = subject;
    return commitment.kind === 'amount'
        ? rows
              .filter(r => r.currency === contract.currency)
              .reduce((s, r) => s + Number(r.amount), 0)
        : rows.reduce((s, r) => s + Number(r.quantity), 0);
}

// Reads consumption through the existing service and port; a missing, failing or stale source is an outcome, never zeros.
@Injectable()
export class CommitmentFiguresService {
    constructor(
        private readonly consumption: ContractCommitmentConsumptionService,
        private readonly port: ContractConsumptionPort,
    ) {}

    async read(
        ctx: RequestContext,
        subjects: readonly CommitmentSubject[],
        today: string,
        now: Date,
    ): Promise<FiguresOutcome> {
        try {
            const snapshot = await this.port.snapshotAt(ctx);
            if (snapshot && snapshotStale(snapshot, now)) {
                Logger.warn(
                    `Consumption snapshot of ${snapshot.toISOString()} is stale`,
                    loggerCtx,
                );
                return { kind: 'unread', state: 'STALE' };
            }
            const computed = await this.consumption.compute(ctx, subjects);
            const figures = new Map<number, CommitmentFigures>();
            const longOnes: CommitmentSubject[] = [];
            for (const subject of subjects) {
                const own = computed.get(String(subject.commitment.id));
                if (own?.state !== 'OK') continue;
                figures.set(Number(subject.commitment.id), {
                    consumed: Number(own.consumed),
                    tailConsumed: null,
                });
                const period = periodOf(subject);
                if (usesTail(daysInPeriod(period.from, period.to))) longOnes.push(subject);
            }
            await this.readTails(ctx, longOnes, today, figures);
            return { kind: 'ok', figures };
        } catch (error) {
            if (!(error instanceof ContractConsumptionUnavailableError)) throw error;
            Logger.warn(`Commitment consumption could not be read: ${error.message}`, loggerCtx);
            return { kind: 'unread', state: 'UNAVAILABLE' };
        }
    }

    private async readTails(
        ctx: RequestContext,
        subjects: CommitmentSubject[],
        today: string,
        figures: Map<number, CommitmentFigures>,
    ): Promise<void> {
        if (subjects.length === 0) return;
        const requests = subjects.map(subject => {
            const window = tailWindow(periodOf(subject).from, today);
            return {
                ...consumptionRequestOf(subject),
                key: tailKey(subject),
                from: window.from,
                to: window.to,
            };
        });
        const answers = await this.port.fetch(ctx, requests);
        for (const subject of subjects) {
            const own = figures.get(Number(subject.commitment.id));
            if (own) own.tailConsumed = tailSum(subject, answers.get(tailKey(subject)) ?? []);
        }
    }
}

export function periodOf(subject: CommitmentSubject): { from: string; to: string } {
    const { commitment, contract } = subject;
    return {
        from: (commitment.validFrom ?? contract.validFrom) as string,
        to: (commitment.validTo ?? contract.validTo) as string,
    };
}
