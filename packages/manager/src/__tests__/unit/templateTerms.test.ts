import { describe, expect, it } from 'vitest';
import { emptyDraft } from '../../utils/rebateDraft';
import { emptyProgramForm } from '../../utils/rebateProgramDraft';
import {
    applyAgreementRules,
    applyProgramRules,
    TERM_ISSUE,
    type TemplateRule,
} from '../../utils/templateTerms';

const rule = (field: string, patch: Partial<TemplateRule> = {}): TemplateRule => ({
    field,
    presence: 'optional',
    ...patch,
});

describe('template rules in the rebate forms', () => {
    it('puts locked values in, money in whole units, and drops a commitment next to a fixed goal', () => {
        const form = {
            ...emptyDraft(),
            goalPartnerCommitmentUuid: 'c',
            settlementInterval: 'month',
        };
        applyAgreementRules(form, [
            rule('settlementInterval', { presence: 'locked', default: 'year' }),
            rule('ratePercent', { presence: 'locked', default: '3' }),
            rule('goalAmount', { presence: 'hidden', default: '150000' }),
        ]);
        expect(form.settlementInterval).toBe('year');
        expect(form.steps[0].rate).toBe('3');
        expect(form.goalAmount).toBe('1500');
        expect(form.goalPartnerCommitmentUuid).toBe('');
    });

    it('prefills a new draft only', () => {
        const rules = [rule('limitAmount', { default: '100' })];
        const fresh = emptyDraft();
        applyAgreementRules(fresh, rules);
        expect(fresh.limit).toBe('1');
        const stored = { ...emptyDraft(), uuid: 'a' };
        applyAgreementRules(stored, rules);
        expect(stored.limit).toBe('');
    });

    it('rules out "no limit" under a ceiling and keeps it where the template says nothing', () => {
        const form = emptyProgramForm();
        applyProgramRules(form, [rule('limitProgram', { max: 500_000 })]);
        expect(form.noTotalLimit).toBe(false);
        expect(form.noEachLimit).toBe(true);
    });

    it('reads the field and the problem from a server issue', () => {
        expect(TERM_ISSUE.exec('TERM_LIMIT_EACH_ABOVE_MAX')?.slice(1)).toEqual([
            'LIMIT_EACH',
            'ABOVE_MAX',
        ]);
    });
});
