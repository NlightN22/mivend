import { describe, expect, it } from 'vitest';
import { emptyDraft } from '../../utils/rebateDraft';
import { emptyProgramForm } from '../../utils/rebateProgramDraft';
import {
    agreementInputIssues,
    agreementServerIssues,
    programInputIssues,
    programServerIssues,
} from '../../utils/rebateFormIssues';
import en from '../../i18n/en/formValidation';
import ru from '../../i18n/ru/formValidation';

const fields = (issues: { field: string | null }[]) => issues.map(i => i.field);

describe('required inputs', () => {
    it('asks for the template before the fields that depend on it', () => {
        expect(fields(agreementInputIssues(emptyDraft()))).toEqual([
            'template',
            'periodFrom',
            'periodTo',
            'step-0-rate',
        ]);
        expect(fields(programInputIssues({ ...emptyProgramForm(), templateUuid: 't' }))).toEqual(
            expect.arrayContaining(['metric', 'interval', 'goalKind', 'budgetPolicy']),
        );
    });

    it('asks for a limit only when "no limit" is not ticked', () => {
        const form = { ...emptyProgramForm(), noTotalLimit: false };
        expect(programInputIssues(form)).toContainEqual({
            field: 'totalLimit',
            code: 'LIMIT_EMPTY',
            kind: 'fill',
        });
        expect(fields(programInputIssues(form))).not.toContain('eachLimit');
    });
});

describe('server issue codes', () => {
    const form = {
        ...emptyDraft(),
        steps: [
            { threshold: '100', rate: '5' },
            { threshold: '50', rate: '3' },
        ],
    };

    it('points at the step that breaks the rule', () => {
        expect(fields(agreementServerIssues(['NOT_ASCENDING', 'RATE_NOT_RISING'], form))).toEqual([
            'step-1-threshold',
            'step-1-rate',
        ]);
    });

    it('keeps a rate above the template maximum apart from fill errors', () => {
        expect(agreementServerIssues(['RATE_ABOVE_TEMPLATE_MAXIMUM'], form)).toEqual([
            { field: 'scale', code: 'RATE_ABOVE_TEMPLATE_MAXIMUM', kind: 'financial' },
        ]);
    });

    it('leaves a code without a control unlinked and finds the wrong program limit', () => {
        expect(fields(agreementServerIssues(['CURRENCY_INVALID'], form))).toEqual([null]);
        const program = { ...emptyProgramForm(), noTotalLimit: false, totalLimit: '0' };
        expect(fields(programServerIssues(['LIMIT_INVALID'], program))).toEqual(['totalLimit']);
    });

    it('has the same client texts in both languages', () => {
        expect(Object.keys(ru.codes)).toEqual(Object.keys(en.codes));
    });
});
