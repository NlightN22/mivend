import type { AssortmentTerms } from '../rebate-assortment';
import type { GrowthTerms } from '../rebate-growth';
import { thresholdText } from './rebate-supplement-values';

export type Lang = 'ru' | 'en';

export interface NamedGoodsCondition {
    products: string[];
    brands: string[];
    categories: string[];
}

export interface AnnexScope {
    include: NamedGoodsCondition[];
    exclude: NamedGoodsCondition[];
    // Null: every counterparty of the partner.
    counterparties: string[] | null;
}

export interface AnnexTerms {
    metric: string;
    settlementInterval: string;
    currency: string;
    limitAmount: number | null;
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
}

const INTERVAL: Record<string, Record<Lang, string>> = {
    month: { ru: 'ежемесячно', en: 'monthly' },
    quarter: { ru: 'ежеквартально', en: 'quarterly' },
    'half-year': { ru: 'раз в полугодие', en: 'every half-year' },
    year: { ru: 'ежегодно', en: 'yearly' },
    end: { ru: 'по окончании периода соглашения', en: 'at the end of the agreement period' },
};

function metricText(t: AnnexTerms, lang: Lang): string {
    const ru = lang === 'ru';
    if (t.metric === 'volume') {
        return ru
            ? 'Пороги шкалы заданы в килограммах отгруженных товаров за вычетом возвратов; процент начисляется на сумму тех же товаров, товары без веса не учитываются.'
            : 'The scale thresholds are kilograms of goods shipped net of returns; the percent applies to the money of the same goods, goods without a weight are left out.';
    }
    if (t.metric === 'commitment-fulfilment') {
        return ru
            ? 'Бонус начисляется, только если обязательство партнёра выполнено не менее чем на 100 % за весь его срок: ставка применяется к сумме оплаченных покупок по обязательству. Для обязательства в килограммах товары без веса не учитываются.'
            : 'The bonus is paid only when the partner commitment is fulfilled by at least 100 % over its whole period: the rate applies to the money of the paid purchases under it. For a commitment in kilograms, goods without a weight are left out.';
    }
    if (t.metric === 'assortment' && t.assortment) {
        const { target, items } = t.assortment;
        const list = items.map(i => i.name).join(', ');
        return ru
            ? `Бонус начисляется на оборот интервала, если за интервал отгружено не менее ${target} из ${items.length} позиций: ${list}.`
            : `The bonus is paid on the turnover of the interval when at least ${target} of the ${items.length} listed items were shipped in it: ${list}.`;
    }
    if (t.metric === 'growth' && t.growth) {
        const before = t.growth.basePeriod === 'year-before';
        const minimum =
            t.growth.minimumBase === null
                ? ''
                : ru
                  ? ` Минимальная база: ${thresholdText('turnover', t.growth.minimumBase)} ${t.currency}.`
                  : ` Minimum base: ${thresholdText('turnover', t.growth.minimumBase)} ${t.currency}.`;
        return ru
            ? `Пороги шкалы заданы в процентах прироста оборота к базе (${before ? 'тот же интервал годом ранее' : 'предыдущий интервал той же длины'}); ставка применяется ко всему обороту интервала.${minimum}`
            : `The scale thresholds are percents of turnover growth over the base (${before ? 'the same interval a year before' : 'the interval of the same length right before'}); the rate applies to the whole turnover of the interval.${minimum}`;
    }
    return ru
        ? 'Пороги шкалы заданы суммой оборота.'
        : 'The scale thresholds are turnover amounts.';
}

export function accrualRuleText(t: AnnexTerms, lang: Lang): string {
    const interval = INTERVAL[t.settlementInterval]?.[lang] ?? t.settlementInterval;
    const base =
        lang === 'ru'
            ? `База: отгрузки за вычетом возвратов. Расчёт: ${interval}.`
            : `Base: shipped sales net of returns. Settled ${interval}.`;
    return `${base} ${metricText(t, lang)}`;
}

function conditionText(c: NamedGoodsCondition, lang: Lang): string {
    const ru = lang === 'ru';
    const parts = [
        [ru ? 'товары' : 'products', c.products],
        [ru ? 'бренды' : 'brands', c.brands],
        [ru ? 'категории' : 'categories', c.categories],
    ] as const;
    return parts
        .filter(([, names]) => names.length > 0)
        .map(([label, names]) => `${label}: ${names.join(', ')}`)
        .join(ru ? ' и одновременно ' : ' and also ');
}

export function goodsText(scope: AnnexScope, lang: Lang): string {
    const ru = lang === 'ru';
    const or = ru ? '; либо ' : '; or ';
    const included = scope.include.length
        ? scope.include.map(c => conditionText(c, lang)).join(or)
        : ru
          ? 'все товары'
          : 'all goods';
    if (!scope.exclude.length) return included;
    const excluded = scope.exclude.map(c => conditionText(c, lang)).join('; ');
    return `${included}. ${ru ? 'Кроме' : 'Except'}: ${excluded}`;
}

export function counterpartiesText(scope: AnnexScope, lang: Lang): string {
    if (scope.counterparties) return scope.counterparties.join(', ');
    return lang === 'ru' ? 'все контрагенты партнёра' : 'all counterparties of the partner';
}

export function payoutLimitText(t: AnnexTerms, lang: Lang): string {
    if (t.limitAmount === null) return lang === 'ru' ? 'без ограничения' : 'no limit';
    return `${thresholdText('turnover', t.limitAmount)} ${t.currency}`;
}

export function annexValues(terms: AnnexTerms, scope: AnnexScope): Record<string, string> {
    return {
        accrualRuleTextRu: accrualRuleText(terms, 'ru'),
        accrualRuleTextEn: accrualRuleText(terms, 'en'),
        goodsTextRu: goodsText(scope, 'ru'),
        goodsTextEn: goodsText(scope, 'en'),
        counterpartiesTextRu: counterpartiesText(scope, 'ru'),
        counterpartiesTextEn: counterpartiesText(scope, 'en'),
        payoutLimitTextRu: payoutLimitText(terms, 'ru'),
        payoutLimitTextEn: payoutLimitText(terms, 'en'),
    };
}
