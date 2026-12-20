import { formatKilograms, formatMoney } from '../i18n/format';

export const VOLUME_METRIC = 'volume';

// A volume step starts at whole kilograms; null when the text is not such a number.
export const kilogramStep = (text: string): number | null => {
    const clean = text.replace(/\s/g, '');
    return /^\d{1,12}$/.test(clean) ? Number(clean) : null;
};

export const thresholdText = (
    metric: string | undefined,
    value: number,
    currency: string,
): string =>
    metric === VOLUME_METRIC
        ? formatKilograms(value)
        : formatMoney(value, currency, { maximumFractionDigits: 0 });
