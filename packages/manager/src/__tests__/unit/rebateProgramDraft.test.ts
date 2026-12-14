import { describe, expect, it } from 'vitest';
import { emptyProgramForm, programFormToInput } from '../../utils/rebateProgramDraft';
import {
    approvalNotice,
    programActions,
    canJoinProgram,
    isListFull,
} from '../../utils/rebateProgramView';

const filled = () => ({
    ...emptyProgramForm(),
    templateUuid: 'tpl',
    periodFrom: '2027-01-01',
    periodTo: '2027-03-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    goalKind: 'threshold',
    budgetPolicy: 'stop',
    steps: [{ threshold: '0', rate: '2,5' }],
});

describe('program form to input', () => {
    it('sends no limit as null and amounts in minor units', () => {
        const form = { ...filled(), goalAmount: '1000.50' };
        const result = programFormToInput(form, 'RUB');
        if (!('input' in result)) throw new Error('expected input');
        expect(result.input.limitPerParticipant).toBeNull();
        expect(result.input.limitProgram).toBeNull();
        expect(result.input.goalAmount).toBe(100050);
        expect(result.input.scale).toEqual([{ threshold: 0, ratePercent: 2.5 }]);
    });

    it('refuses an empty limit that is not marked as none', () => {
        const result = programFormToInput({ ...filled(), noEachLimit: false }, 'RUB');
        expect(result).toEqual({ error: 'LIMIT_EMPTY' });
    });

    it('refuses an unreadable number', () => {
        const result = programFormToInput({ ...filled(), goalAmount: 'abc' }, 'RUB');
        expect(result).toEqual({ error: 'NUMBER_UNREADABLE' });
    });

    it('carries the stored base period through unchanged', () => {
        const form = {
            ...filled(),
            basePeriodFrom: '2026-01-01',
            basePeriodTo: '2026-03-31',
            zeroBaseAllowed: true,
        };
        const result = programFormToInput(form, 'RUB');
        if (!('input' in result)) throw new Error('expected input');
        expect(result.input.basePeriodFrom).toBe('2026-01-01');
        expect(result.input.zeroBaseAllowed).toBe(true);
    });
});

describe('program view rules', () => {
    it('offers moves by status and never direct activation', () => {
        expect(programActions('draft')).toEqual(['submit']);
        expect(programActions('approval')).toEqual([]);
        expect(programActions('active')).toEqual(['suspend', 'end']);
        expect(programActions('suspended')).toEqual(['resume', 'end']);
        expect(programActions('ended')).toEqual([]);
    });

    it('says why a draft is not running and keeps the approver comment', () => {
        const last = { state: 'returned', comment: 'Rate is too high', detail: null };
        expect(approvalNotice('draft', null)?.key).toBe('draft');
        expect(approvalNotice('draft', last)).toMatchObject({
            key: 'returned',
            variant: 'warning',
            comment: 'Rate is too high',
        });
        expect(approvalNotice('approval', last)).toMatchObject({ key: 'waiting', comment: null });
        expect(approvalNotice('active', last)).toBeNull();
    });

    it('allows joining only a running program', () => {
        expect(canJoinProgram('active')).toBe(true);
        expect(canJoinProgram('suspended')).toBe(false);
    });

    it('says the list is full at the take', () => {
        expect(isListFull(new Array(100).fill({}), 100)).toBe(true);
        expect(isListFull([], 100)).toBe(false);
    });
});
