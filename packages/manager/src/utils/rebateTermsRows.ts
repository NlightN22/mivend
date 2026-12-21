import { formatDate, formatKilograms } from '../i18n/format';
import { ASSORTMENT_METRIC } from './rebateAssortment';
import type { RebateDraftForm } from './rebateDraft';
import { FULFILMENT_METRIC } from './rebateFulfilment';
import { GROWTH_METRIC } from './rebateGrowth';
import { kilogramStep, VOLUME_METRIC } from './rebateVolume';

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
    progressive?: boolean;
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
    const items = form.metric === ASSORTMENT_METRIC ? form.assortment : null;
    const fulfilling = form.metric === FULFILMENT_METRIC;
    const goal = items
        ? t('rebateAssortment.condition', { target: items.target, total: items.items.length })
        : names.commitment
          ? t('rebateTerms.summary.commitment', { number: names.commitment })
          : form.goalAmount
            ? money(form.goalAmount)
            : t('rebateTerms.summary.noGoal');
    const growing = form.metric === GROWTH_METRIC;
    const from = (typed: string): string => {
        if (form.metric !== VOLUME_METRIC) return money(typed);
        const kg = kilogramStep(typed);
        return kg === null ? typed : formatKilograms(kg);
    };
    const scale = fulfilling
        ? t('rebateFulfilment.summary', {
              number: names.commitment ?? '—',
              rate: form.steps[0].rate,
          })
        : items
          ? t('partners.rebate.rate', { rate: form.steps[0].rate })
          : growing
            ? form.steps
                  .map(s => t('rebateGrowth.step', { from: s.threshold, rate: s.rate }))
                  .join('; ')
            : form.steps
                  .map(s =>
                      t('rebateTerms.summary.step', {
                          from: from(s.threshold),
                          rate: s.rate,
                      }),
                  )
                  .join('; ');
    const day = (value: string): string => (value ? formatDate(value) : '—');
    return [
        row('rebateTerms.summary.template', names.template),
        row('rebateTerms.summary.period', `${day(form.periodFrom)} – ${day(form.periodTo)}`),
        row(
            'rebateTerms.summary.goal',
            items ? `${goal}: ${items.items.map(i => i.name).join(', ')}` : goal,
        ),
        ...(growing
            ? [
                  row(
                      'rebateGrowth.compareWith',
                      `${t(`rebateGrowth.basePeriod.${form.growth.basePeriod}`)}${
                          form.growth.minimumBase
                              ? ` · ${t('rebateGrowth.minimum', { amount: money(form.growth.minimumBase) })}`
                              : ''
                      }`,
                  ),
              ]
            : []),
        row(
            'rebateTerms.summary.scale',
            names.progressive ? `${scale}. ${t('partners.rebate.form.progressiveNote')}` : scale,
        ),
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
