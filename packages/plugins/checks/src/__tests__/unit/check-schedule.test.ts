import { describe, expect, it } from 'vitest';

import { CheckRegistry } from '../../check-registry';
import { applySchedule, assertValidSchedule, scheduleState } from '../../check-schedule';
import type { CheckProvider } from '../../registry-types';
import type { Consequence } from '../../types';

const policy = (
    consequence: Consequence,
    warnFrom: string | null,
    blockFrom: string | null,
    enabled = true,
) => ({ consequence, enabled, warnFrom, blockFrom });

const WARN = '2027-02-01';
const BLOCK = '2027-03-01';

describe('schedule state and effect by day', () => {
    it.each([
        ['2027-01-31', 'notStarted', false, 'block'],
        ['2027-02-01', 'warnOnly', true, 'warn'],
        ['2027-02-28', 'warnOnly', true, 'warn'],
        ['2027-03-01', 'inForce', true, 'block'],
        ['2027-03-02', 'inForce', true, 'block'],
    ])('on %s the row is %s', (today, state, enabled, consequence) => {
        const row = policy('block', WARN, BLOCK);
        expect(scheduleState(row, today)).toBe(state);
        const applied = applySchedule(row, today);
        expect(applied.enabled).toBe(enabled);
        expect(applied.consequence).toBe(consequence);
    });

    it('a row without dates is never changed', () => {
        const row = policy('block', null, null);
        expect(scheduleState(row, '2027-02-15')).toBe('none');
        expect(applySchedule(row, '2027-02-15')).toBe(row);
    });

    it('a missing warning date means the warning phase has begun; a missing block date means in force from the warning date', () => {
        expect(applySchedule(policy('block', null, BLOCK), '2020-01-01').consequence).toBe('warn');
        expect(applySchedule(policy('block', WARN, null), '2027-01-01').enabled).toBe(false);
        expect(applySchedule(policy('block', WARN, null), WARN).consequence).toBe('block');
    });

    it('a date never turns a disabled row on', () => {
        for (const today of ['2027-01-01', WARN, BLOCK]) {
            const applied = applySchedule(policy('block', WARN, BLOCK, false), today);
            expect(applied.enabled).toBe(false);
            expect(scheduleState(policy('block', WARN, BLOCK, false), today)).toBe('none');
        }
    });

    it('info stays info and warn stays warn in the warning phase', () => {
        expect(applySchedule(policy('info', WARN, BLOCK), '2027-02-10').consequence).toBe('info');
        expect(applySchedule(policy('warn', WARN, BLOCK), '2027-02-10').consequence).toBe('warn');
    });

    it('caps every consequence stronger than warn', () => {
        for (const c of ['hold', 'block', 'require-approval'] as const) {
            expect(applySchedule(policy(c, WARN, BLOCK), '2027-02-10').consequence).toBe('warn');
        }
    });
});

describe('schedule validation', () => {
    it('refuses reversed dates with a named code and accepts equal ones', () => {
        expect(() => assertValidSchedule({ warnFrom: BLOCK, blockFrom: WARN })).toThrow(
            expect.objectContaining({
                extensions: expect.objectContaining({ code: 'CHECK_SCHEDULE_DATES_REVERSED' }),
            }),
        );
        expect(() => assertValidSchedule({ warnFrom: WARN, blockFrom: WARN })).not.toThrow();
        expect(() => assertValidSchedule({ warnFrom: null, blockFrom: null })).not.toThrow();
    });

    it('refuses a string that is not a calendar day', () => {
        expect(() => assertValidSchedule({ warnFrom: '2027-02-30', blockFrom: null })).toThrow();
        expect(() => assertValidSchedule({ warnFrom: null, blockFrom: 'soon' })).toThrow();
    });
});

describe('registry: one effective policy, hard floor after the schedule', () => {
    const registry = new CheckRegistry();
    registry.registerSubjectType({
        type: 'thing',
        stages: ['pre-reserve', 'draft', 'plain'],
        allowedConsequences: ['info', 'warn', 'hold', 'block'],
        stageConsequences: { plain: [] },
        loadSubject: async () => ({}),
        lockKey: () => 'x',
        visibleSubjectIds: async () => new Set(),
    });
    registry.registerSubjectType({
        type: 'strict',
        stages: ['s'],
        allowedConsequences: ['info', 'block'],
        loadSubject: async () => ({}),
        lockKey: () => 'x',
        visibleSubjectIds: async () => new Set(),
    });
    const provider: CheckProvider = {
        code: 'x.soft',
        subjectType: 'thing',
        stages: ['pre-reserve', 'draft'],
        description: 'd',
        evaluate: () => [],
    };
    const hard: CheckProvider = { ...provider, code: 'x.hard', hard: true };

    it('a scheduled hard control at a gating stage still reads hold after the schedule', () => {
        const row = policy('hold', WARN, BLOCK);
        const effective = registry.effectivePolicy(hard, 'pre-reserve', row, '2027-01-01');
        expect(effective).toMatchObject({ enabled: true, consequence: 'hold' });
        const capped = registry.effectivePolicy(hard, 'pre-reserve', row, '2027-02-10');
        expect(capped.consequence).toBe('hold');
    });

    it('a soft control follows the schedule', () => {
        const row = policy('block', WARN, BLOCK);
        expect(registry.effectivePolicy(provider, 'draft', row, '2027-01-01').enabled).toBe(false);
        expect(registry.effectivePolicy(provider, 'draft', row, '2027-02-10').consequence).toBe(
            'warn',
        );
    });

    it('refuses a schedule for a hard control at a gating stage only', () => {
        expect(() => registry.assertSchedulable(hard, 'pre-reserve')).toThrow(
            expect.objectContaining({
                extensions: expect.objectContaining({ code: 'CHECK_SCHEDULE_HARD_CONTROL' }),
            }),
        );
        expect(() => registry.assertSchedulable(hard, 'draft')).not.toThrow();
        expect(() => registry.assertSchedulable(provider, 'pre-reserve')).not.toThrow();
    });

    it('refuses a schedule where the stage does not allow warn', () => {
        const strict: CheckProvider = {
            ...provider,
            code: 'x.strict',
            subjectType: 'strict',
            stages: ['s'],
        };
        expect(() => registry.assertSchedulable(strict, 's')).toThrow(
            expect.objectContaining({
                extensions: expect.objectContaining({ code: 'CHECK_SCHEDULE_WARN_NOT_ALLOWED' }),
            }),
        );
    });
});
