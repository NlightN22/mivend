import { describe, expect, it } from 'vitest';

import {
    ApprovalEvent,
    ApprovalState,
    IllegalApprovalTransitionError,
    blocksExport,
    transitionApprovalState,
} from '../../approval-state';

const STATES: ApprovalState[] = [
    'NOT_REQUIRED',
    'AWAITING_APPROVAL',
    'NEEDS_MANAGER_DECISION',
    'APPROVED',
];
const EVENTS: ApprovalEvent[] = [
    'requested',
    'approved',
    'rejected',
    'returned',
    'cancelled',
    'not-required',
    'request-failed',
    'edited-still-required',
    'edited-no-longer-required',
    'manager-approved',
    'order-cancelled',
];

const LEGAL: Array<[ApprovalState, ApprovalEvent, ApprovalState]> = [
    ['NOT_REQUIRED', 'requested', 'AWAITING_APPROVAL'],
    ['AWAITING_APPROVAL', 'requested', 'AWAITING_APPROVAL'],
    ['AWAITING_APPROVAL', 'edited-still-required', 'AWAITING_APPROVAL'],
    ['AWAITING_APPROVAL', 'approved', 'APPROVED'],
    ['AWAITING_APPROVAL', 'rejected', 'NEEDS_MANAGER_DECISION'],
    ['AWAITING_APPROVAL', 'returned', 'NEEDS_MANAGER_DECISION'],
    ['AWAITING_APPROVAL', 'cancelled', 'NEEDS_MANAGER_DECISION'],
    ['AWAITING_APPROVAL', 'request-failed', 'NEEDS_MANAGER_DECISION'],
    ['AWAITING_APPROVAL', 'not-required', 'NOT_REQUIRED'],
    ['AWAITING_APPROVAL', 'edited-no-longer-required', 'NOT_REQUIRED'],
    ['NEEDS_MANAGER_DECISION', 'edited-still-required', 'AWAITING_APPROVAL'],
    ['NEEDS_MANAGER_DECISION', 'requested', 'AWAITING_APPROVAL'],
    ['NEEDS_MANAGER_DECISION', 'edited-no-longer-required', 'NOT_REQUIRED'],
    ['NEEDS_MANAGER_DECISION', 'manager-approved', 'APPROVED'],
    ['NEEDS_MANAGER_DECISION', 'order-cancelled', 'NOT_REQUIRED'],
    ['AWAITING_APPROVAL', 'order-cancelled', 'NOT_REQUIRED'],
    ['APPROVED', 'requested', 'AWAITING_APPROVAL'],
    ['APPROVED', 'edited-still-required', 'AWAITING_APPROVAL'],
    ['APPROVED', 'edited-no-longer-required', 'NOT_REQUIRED'],
];

describe('transitionApprovalState', () => {
    it.each(LEGAL)('%s + %s -> %s', (from, event, to) => {
        expect(transitionApprovalState(from, event)).toBe(to);
    });

    const illegal = STATES.flatMap(from =>
        EVENTS.filter(event => !LEGAL.some(([f, e]) => f === from && e === event)).map(
            event => [from, event] as const,
        ),
    );

    it.each(illegal)('%s + %s throws', (from, event) => {
        expect(() => transitionApprovalState(from, event)).toThrow(IllegalApprovalTransitionError);
    });

    it('covers every state/event pair exactly once', () => {
        expect(LEGAL.length + illegal.length).toBe(STATES.length * EVENTS.length);
    });
});

describe('blocksExport', () => {
    it.each([
        ['NOT_REQUIRED', false],
        ['AWAITING_APPROVAL', true],
        ['NEEDS_MANAGER_DECISION', true],
        ['APPROVED', false],
    ] as const)('%s -> %s', (state, expected) => {
        expect(blocksExport(state)).toBe(expected);
    });
});
