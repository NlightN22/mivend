import { ref, type Ref } from 'vue';
import { adminApi } from '../api/client';
import { DefaultCurrencyDocument } from '../api/generated/graphql';
import { moneyTag } from '../i18n/format';

const currencyCode = ref<string | null>(null);
let loading: Promise<void> | null = null;

function ensureLoaded(): void {
    if (currencyCode.value || loading) return;
    loading = adminApi(DefaultCurrencyDocument)
        .then(data => {
            currencyCode.value = data.activeChannel.defaultCurrencyCode;
        })
        .catch(() => undefined)
        .finally(() => {
            loading = null;
        });
}

function format(amount: number, code: string | null, fractionDigits = 0): string {
    const options: Intl.NumberFormatOptions = {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
    };
    if (code)
        Object.assign(options, {
            style: 'currency',
            currency: code,
            currencyDisplay: 'narrowSymbol',
        });
    return new Intl.NumberFormat(moneyTag(), options).format(amount);
}

function symbolOf(code: string | null): string {
    if (!code) return '';
    const parts = new Intl.NumberFormat(moneyTag(), {
        style: 'currency',
        currency: code,
        currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find(p => p.type === 'currency')?.value ?? code;
}

export function useCurrency(): {
    formatWhole: (amount: number) => string;
    formatMinor: (amount: number) => string;
    formatMinorExact: (amount: number) => string;
    currencyCode: Ref<string | null>;
    currencySymbol: () => string;
} {
    ensureLoaded();
    return {
        formatWhole: amount => format(amount, currencyCode.value),
        formatMinor: amount => format(amount / 100, currencyCode.value),
        formatMinorExact: amount => format(amount / 100, currencyCode.value, 2),
        currencyCode,
        currencySymbol: () => symbolOf(currencyCode.value),
    };
}
