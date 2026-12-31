export type Lang = 'ru' | 'en';

// How a settlement interval reads inside a sentence, per document language; an unknown code is printed as it is.
const INTERVAL: Record<string, Record<Lang, string>> = {
    month: { ru: 'ежемесячно', en: 'monthly' },
    quarter: { ru: 'ежеквартально', en: 'quarterly' },
    'half-year': { ru: 'раз в полугодие', en: 'every half-year' },
    year: { ru: 'ежегодно', en: 'yearly' },
    end: { ru: 'по окончании периода соглашения', en: 'at the end of the agreement period' },
};

export function intervalText(code: string, lang: Lang): string {
    return INTERVAL[code]?.[lang] ?? code;
}
