import { computed, watch, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { focusFormField, type ErrorSummaryItem } from '@mivend/ui-kit';
import type { FormIssue } from '../utils/rebateFormIssues';
import { TERM_ISSUE } from '../utils/templateTerms';

export interface FormError {
    key: string;
    issues: string[];
    fields: FormIssue[];
}

interface Options {
    idPrefix: string;
    errorsPrefix: string;
    issuesPrefix: string;
    fieldLabel: (field: string) => string;
}

const CLIENT_CODES = [
    'REQUIRED',
    'AMOUNT_UNREADABLE',
    'RATE_UNREADABLE',
    'LIMIT_EMPTY',
    'GROWTH_STEP_UNREADABLE',
    'KILOGRAM_STEP_UNREADABLE',
];

export function useFormIssueView(error: Ref<FormError | null>, options: Options) {
    const { t, te } = useI18n();
    const fieldId = (field: string): string => `${options.idPrefix}-${field}`;

    const codeText = (code: string): string => {
        const term = TERM_ISSUE.exec(code);
        if (term) return t(`rebateTerms.issue.${term[2]}`);
        const prefix = CLIENT_CODES.includes(code) ? 'formValidation.codes' : options.issuesPrefix;
        const key = `${prefix}.${code}`;
        return te(key) ? t(key) : code;
    };
    const label = (field: string): string => {
        const step = /^step-(\d+)-(threshold|rate)$/.exec(field);
        if (!step) return options.fieldLabel(field);
        const column = step[2] === 'rate' ? 'stepRate' : 'stepFrom';
        return `${t('formValidation.step', { n: Number(step[1]) + 1 })}, ${t(`partners.rebate.form.${column}`)}`;
    };

    const items = (kind: FormIssue['kind']): ErrorSummaryItem[] =>
        (error.value?.fields ?? [])
            .filter(i => i.kind === kind)
            .map(i =>
                i.field
                    ? { id: fieldId(i.field), text: `${label(i.field)}: ${codeText(i.code)}` }
                    : { text: codeText(i.code) },
            );
    const fillItems = computed(() => items('fill'));
    const financialItems = computed(() => items('financial'));

    // A refusal that is only a financial deviation is not presented as a fill error.
    const head = computed(() => {
        if (!error.value || (financialItems.value.length && !fillItems.value.length)) return '';
        const key = `${options.errorsPrefix}.${error.value.key}`;
        return te(key)
            ? t(key, { number: error.value.issues[0] ?? '' })
            : t(`${options.errorsPrefix}.FAILED`);
    });

    const textOf = (kind: FormIssue['kind'], field: string): string =>
        (error.value?.fields ?? [])
            .filter(i => i.kind === kind && i.field === field)
            .map(i => codeText(i.code))
            .join('; ');
    const errorOf = (field: string): string => textOf('fill', field);
    const warningOf = (field: string): string => textOf('financial', field);

    watch(
        error,
        () => {
            const first = [...fillItems.value, ...financialItems.value].find(i => i.id);
            if (first?.id) focusFormField(first.id);
        },
        { flush: 'post' },
    );

    return { fieldId, head, fillItems, financialItems, errorOf, warningOf };
}
