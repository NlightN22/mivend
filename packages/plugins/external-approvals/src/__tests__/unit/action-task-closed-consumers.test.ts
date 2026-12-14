import { describe, expect, it } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { CommitmentDecisionCloseHandler } from '../../commitment-decision/commitment-decision-close.handler';
import { PlanReviewCloseHandler } from '../../plan-review/plan-review-close.handler';
import { TerritoryTaskCloseHandler } from '../../territory-task/territory-task-close.handler';
import { parseClosed } from '../../territory-task/territory-task-close.handler';

const closed = (kind: string, outcome: string): string =>
    JSON.stringify({
        eventType: 'action-task.closed',
        payload: { kind, businessKey: 'key-1', outcome },
    });
const ctx = {} as RequestContext;
// A handler that reaches the database is a failure: these events are not its own.
const noDatabase = new Proxy(
    {},
    {
        get() {
            throw new Error('the handler touched the database');
        },
    },
) as unknown as TransactionalConnection;

describe('action-task.closed consumers and the partner.followup outcomes', () => {
    it.each(['completed', 'not-needed', 'auto-closed'])(
        'the other kinds ignore a %s event of partner.followup without rejecting it',
        async outcome => {
            const value = closed('partner.followup', outcome);
            expect(
                await new TerritoryTaskCloseHandler(noDatabase).tryHandle(ctx, value),
            ).toBeNull();
            expect(await new PlanReviewCloseHandler(noDatabase).tryHandle(ctx, value)).toBeNull();
            expect(
                await new CommitmentDecisionCloseHandler(noDatabase).tryHandle(ctx, value),
            ).toBeNull();
        },
    );

    it('parses not-needed only where the kind allows it', () => {
        const value = closed('partner.followup', 'not-needed');
        expect(parseClosed(value, 'partner.followup', ['not-needed'])).toEqual({
            businessKey: 'key-1',
            outcome: 'not-needed',
        });
        expect(parseClosed(value, 'partner.followup')).toBe('invalid');
        expect(parseClosed(closed('plan.review', 'not-needed'), 'plan.review')).toBe('invalid');
    });

    it('still reads completed and auto-closed for every kind', () => {
        for (const outcome of ['completed', 'auto-closed'])
            expect(parseClosed(closed('partner.followup', outcome), 'partner.followup')).toEqual({
                businessKey: 'key-1',
                outcome,
            });
    });
});
