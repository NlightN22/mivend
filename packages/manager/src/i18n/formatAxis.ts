import { moneyTag } from './format';

// Short axis amounts: thousands and millions with the localized unit template, "{n}" is the number.
export function formatAxisTick(
    value: number,
    templates: { thousand: string; million: string },
    locale: string = moneyTag(),
): string {
    const abs = Math.abs(value);
    const [scaled, template] =
        abs >= 1_000_000
            ? [value / 1_000_000, templates.million]
            : abs >= 1_000
              ? [value / 1_000, templates.thousand]
              : [value, '{n}'];
    const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(scaled);
    return template.replace('{n}', text);
}
