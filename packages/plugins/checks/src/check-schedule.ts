import { I18nError } from '@vendure/core';
import { assertIsoDay } from 'shared';

import { CONSEQUENCE_STRENGTH, Consequence } from './types';

export interface PolicySchedule {
    warnFrom: string | null;
    blockFrom: string | null;
}

export type ScheduleState = 'none' | 'notStarted' | 'warnOnly' | 'inForce';

// Stable codes of the schedule refusals; the manager translates them, the English text is the fallback.
export const CHECK_SCHEDULE_ERRORS = {
    hardControl: [
        'CHECK_SCHEDULE_HARD_CONTROL',
        'A hard control cannot be skipped or softened by a schedule',
    ],
    warnNotAllowed: [
        'CHECK_SCHEDULE_WARN_NOT_ALLOWED',
        'The warning phase needs the warn consequence, which this stage does not allow',
    ],
    datesReversed: [
        'CHECK_SCHEDULE_DATES_REVERSED',
        'The block date is earlier than the warning date',
    ],
} as const;

export class CheckScheduleRefusedError extends I18nError {
    constructor(reason: keyof typeof CHECK_SCHEDULE_ERRORS) {
        const [code, message] = CHECK_SCHEDULE_ERRORS[reason];
        super(message, {}, code);
    }
}

export function assertValidSchedule(schedule: PolicySchedule): void {
    const { warnFrom, blockFrom } = schedule;
    if (warnFrom) assertIsoDay(warnFrom, 'warnFrom');
    if (blockFrom) assertIsoDay(blockFrom, 'blockFrom');
    if (warnFrom && blockFrom && blockFrom < warnFrom) {
        throw new CheckScheduleRefusedError('datesReversed');
    }
}

export function hasSchedule(schedule: PolicySchedule): boolean {
    return Boolean(schedule.warnFrom || schedule.blockFrom);
}

// A date never turns a disabled row on; a missing warning date means the warning phase has already begun.
export function scheduleState(
    policy: { enabled: boolean } & PolicySchedule,
    today: string,
): ScheduleState {
    if (!policy.enabled || !hasSchedule(policy)) return 'none';
    if (policy.warnFrom && today < policy.warnFrom) return 'notStarted';
    if (policy.blockFrom && today < policy.blockFrom) return 'warnOnly';
    return 'inForce';
}

// Applied once, before the hard-control floor, so every reader of a policy sees the same rule.
export function applySchedule<
    P extends { consequence: Consequence; enabled: boolean } & PolicySchedule,
>(policy: P, today: string): P {
    const state = scheduleState(policy, today);
    if (state === 'notStarted') return { ...policy, enabled: false };
    if (
        state === 'warnOnly' &&
        CONSEQUENCE_STRENGTH[policy.consequence] > CONSEQUENCE_STRENGTH.warn
    ) {
        return { ...policy, consequence: 'warn' };
    }
    return policy;
}
