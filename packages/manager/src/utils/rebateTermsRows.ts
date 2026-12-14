import { formatDate } from '../i18n/format';
import type { RebateDraftForm } from './rebateDraft';

export interface TermRow {
    term: string;
    value: string;
}

export interface AgreementTermNames {
    template: string;
    commitment: string | null;
    goods: boolean;
    counterparties: boolean;
    currency: string;
}

// The terms in words, from what is typed in the form.
export function agreementTermRows(
    t: (key: string, named?: Record<string, unknown>) => string,
    form: RebateDraftForm,
    names: AgreementTermNames,
): TermRow[] {
    const row = (key: string, value: string): TermRow => ({ term: t(key), value });
    const money = (typed: string): string => `${typed} ${names.currency}`;
    const state = (set: boolean): string => t(`rebateTerms.scope.${set ? 'set' : 'notSet'}`);
    const goal = names.commitment
        ? t('rebateTerms.summary.commitment', { number: names.commitment })
        : form.goalAmount
          ? money(form.goalAmount)
          : t('rebateTerms.summary.noGoal');
    const scale = form.steps
        .map(s => t('rebateTerms.summary.step', { from: money(s.threshold), rate: s.rate }))
        .join('; ');
    const day = (value: string): string => (value ? formatDate(value) : '—');
    return [
        row('rebateTerms.summary.template', names.template),
        row('rebateTerms.summary.period', `${day(form.periodFrom)} – ${day(form.periodTo)}`),
        row('rebateTerms.summary.goal', goal),
        row('rebateTerms.summary.scale', scale),
        row(
            'rebateTerms.summary.metric',
            form.metric ? t(`partners.rebate.metric.${form.metric}`) : '—',
        ),
        row(
            'rebateTerms.summary.interval',
            form.settlementInterval
                ? t(`partners.rebate.interval.${form.settlementInterval}`)
                : '—',
        ),
        row(
            'rebateTerms.summary.limit',
            form.limit ? money(form.limit) : t('rebateTerms.summary.noLimit'),
        ),
        row('rebateTerms.scope.goods', state(names.goods)),
        row('rebateTerms.scope.counterparties', state(names.counterparties)),
    ];
}
