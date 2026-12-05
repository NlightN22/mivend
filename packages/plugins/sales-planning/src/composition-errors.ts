import { GraphQLError } from 'graphql';

import { DROPPED_LINES_SHOWN, carriesAmounts, dropConfirmation } from './composition-drop';
import type { LineDraft } from './line-tree';

export const COMPOSITION_CHANGED = 'COMPOSITION_CHANGED';
export const COMPOSITION_LOCKED = 'COMPOSITION_LOCKED';
export const COMPOSITION_DROPS_LINES = 'COMPOSITION_DROPS_LINES';
export const CUSTOMER_OUTSIDE_COMPOSITION = 'CUSTOMER_OUTSIDE_COMPOSITION';
export const CUSTOMER_REPEATED = 'CUSTOMER_REPEATED';

const refusal = (code: string, message: string): GraphQLError =>
    new GraphQLError(message, { extensions: { code } });

export const compositionChanged = (): GraphQLError =>
    refusal(
        COMPOSITION_CHANGED,
        'The territory composition changed since the draft was composed: refresh it',
    );

export const compositionLocked = (): GraphQLError =>
    refusal(COMPOSITION_LOCKED, 'Parts were submitted: the composition cannot be refreshed');

export type DroppedLine = Pick<
    LineDraft,
    'kind' | 'subjectId' | 'metric' | 'targetAmount' | 'proposalAmount' | 'amount'
> & { subjectName?: string | null };

export class CompositionDropsLinesError extends GraphQLError {
    readonly dropped: DroppedLine[];

    constructor(lines: readonly LineDraft[]) {
        const dropped = lines.slice(0, DROPPED_LINES_SHOWN).map(line => ({
            kind: line.kind,
            subjectId: line.subjectId,
            metric: line.metric,
            targetAmount: line.targetAmount,
            proposalAmount: line.proposalAmount,
            amount: line.amount,
        }));
        super('Refreshing the composition drops lines with amounts: confirm it', {
            extensions: {
                code: COMPOSITION_DROPS_LINES,
                confirmation: dropConfirmation(lines),
                total: lines.length,
                dropped,
            },
        });
        this.dropped = dropped;
    }
}

// Lines with entered figures leave only against the confirmation of exactly them.
export function assertDropConfirmed(
    dropped: readonly LineDraft[],
    confirmation: string | null,
): void {
    const lost = dropped.filter(carriesAmounts);
    if (lost.length && confirmation !== dropConfirmation(lost)) {
        throw new CompositionDropsLinesError(lost);
    }
}

export const customerOutsideComposition = (): GraphQLError =>
    refusal(
        CUSTOMER_OUTSIDE_COMPOSITION,
        'A territory plan takes only the customers of its frozen composition',
    );

export const customerRepeated = (): GraphQLError =>
    refusal(CUSTOMER_REPEATED, 'A territory plan holds a customer only once per KPI');
