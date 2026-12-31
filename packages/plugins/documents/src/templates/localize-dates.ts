import type { RebateDocumentValue } from '@mivend/plugin-rebate';

import type { TemplateLanguage } from './template-language';

const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

const ruDates = (text: string): string => text.replace(ISO_DATE, '$3.$2.$1');

// Forms whose builders know no language carry ISO dates; the Russian body prints DD.MM.YYYY, English keeps ISO.
export function localizeDates(
    values: Record<string, RebateDocumentValue>,
    language: TemplateLanguage,
): Record<string, RebateDocumentValue> {
    if (language === 'en') return values;
    return Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
            key,
            typeof value === 'string'
                ? ruDates(value)
                : value && typeof value === 'object'
                  ? { rows: value.rows.map(row => row.map(ruDates)) }
                  : value,
        ]),
    );
}
