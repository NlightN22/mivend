import { i18n } from './index';
import { regionalTag } from './locales';

export function activeTag(): string {
    return regionalTag(i18n.global.locale.value);
}

// Staff read day-first dates in every language: 13.11.2026 (ru), 13/11/2026 (en-GB).
export function formatDate(value: string | number | Date, locale: string = activeTag()): string {
    return new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(new Date(value));
}

// Money keeps the en-US style in English and the ru-RU style in Russian.
export function moneyTag(locale: string = i18n.global.locale.value): string {
    return locale === 'ru' ? 'ru-RU' : 'en-US';
}

// A rate or percent keeps the decimal separator of the language: 1,5 (ru), 1.5 (en).
export function formatPercent(value: number, locale: string = moneyTag()): string {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

export function formatKilograms(kg: number, locale: string = moneyTag()): string {
    return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: 'kilogram',
        maximumFractionDigits: 3,
    }).format(kg);
}

export function formatMoney(
    minor: number,
    currency: string,
    options: Intl.NumberFormatOptions = {},
    locale: string = moneyTag(),
): string {
    return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        ...options,
    }).format(minor / 100);
}

export function formatDateTime(
    value: string | number | Date,
    locale: string = activeTag(),
): string {
    return new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(new Date(value));
}

export function formatFileSize(bytes: number, locale: string = activeTag()): string {
    const mega = bytes >= 1024 * 1024;
    return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: mega ? 'megabyte' : 'kilobyte',
        maximumFractionDigits: 1,
    }).format(bytes / (mega ? 1024 * 1024 : 1024));
}
