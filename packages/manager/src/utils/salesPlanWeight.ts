import { moneyTag } from '../i18n/format';

export const WEIGHT_UNIT = 'weight_kg';
export const isWeightKpi = (kpi: { unit: string } | null | undefined): boolean =>
    kpi?.unit === WEIGHT_UNIT;

// Plan lines hold integer grams; people type and read kilograms with up to three places.
export function parseKilograms(text: string): number | null {
    const compact = text.replace(/\s/g, '');
    const comma = compact.indexOf(',');
    const dot = compact.indexOf('.');
    const cleaned =
        comma >= 0 && dot >= 0
            ? comma < dot
                ? compact.replace(/,/g, '')
                : compact.replace(/\./g, '').replace(',', '.')
            : compact.replace(',', '.');
    if (!/^\d+(\.\d{1,3})?$/.test(cleaned)) return null;
    const grams = Math.round(Number(cleaned) * 1000);
    return Number.isSafeInteger(grams) ? grams : null;
}

export const formatKilograms = (grams: number): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 3 }).format(grams / 1000);

export const gramsToInputText = (grams: number): string =>
    new Intl.NumberFormat(moneyTag(), {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
    }).format(grams / 1000);
