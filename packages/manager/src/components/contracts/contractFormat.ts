import { i18n } from '../../i18n';
import { formatDate, moneyTag } from '../../i18n/format';

// A calendar day (YYYY-MM-DD) read at noon so the local zone never moves it to a neighbouring day.
export function formatDay(day: string | null): string {
    return day ? formatDate(new Date(`${day}T12:00:00`)) : '—';
}

export function formatTerm(from: string | null, to: string | null): string {
    return from && to ? `${formatDay(from)} — ${formatDay(to)}` : '—';
}

// Kilograms carry their unit; money its currency; stock units are a bare number.
export function formatCommitmentValue(
    value: string | null,
    kind: string,
    currency: string | null,
): string {
    const text = formatDecimal(value, kind === 'amount' ? currency : null);
    return kind === 'weight' && text !== '—'
        ? `${text} ${i18n.global.t('contracts.commitments.unit.weight')}`
        : text;
}

// Server decimals arrive as strings; a currency makes it money, no currency a plain quantity.
export function formatDecimal(value: string | null, currency: string | null = null): string {
    if (value === null || value === '') return '—';
    const number = Number(value);
    if (!currency) {
        return new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 3 }).format(number);
    }
    try {
        return new Intl.NumberFormat(moneyTag(), {
            style: 'currency',
            currency,
            currencyDisplay: 'narrowSymbol',
        }).format(number);
    } catch {
        return `${new Intl.NumberFormat(moneyTag()).format(number)} ${currency}`;
    }
}
