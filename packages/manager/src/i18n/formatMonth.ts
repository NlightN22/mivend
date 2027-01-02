import { moneyTag } from './format';

const parts = (month: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatPart[] =>
    new Intl.DateTimeFormat(moneyTag(), { ...options, timeZone: 'UTC' }).formatToParts(
        new Date(`${month}T00:00:00Z`),
    );

// Month start (YYYY-MM-DD) as a short axis label.
export const monthShort = (month: string): string =>
    parts(month, { month: 'short' })
        .find(p => p.type === 'month')
        ?.value.replace(/\.$/, '') ?? month;

// Month start (YYYY-MM-DD) as "Month Year" for a tooltip title.
export function monthTitle(month: string): string {
    const all = parts(month, { month: 'long', year: 'numeric' });
    const pick = (type: string): string => all.find(p => p.type === type)?.value ?? '';
    const name = pick('month');
    return `${name.charAt(0).toLocaleUpperCase(moneyTag())}${name.slice(1)} ${pick('year')}`;
}
