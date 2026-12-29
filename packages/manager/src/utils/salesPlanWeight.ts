import { moneyTag } from '../i18n/format';

export const WEIGHT_UNIT = 'weight_kg';
export const isWeightKpi = (kpi: { unit: string } | null | undefined): boolean =>
    kpi?.unit === WEIGHT_UNIT;

const groupOf = (): string =>
    new Intl.NumberFormat(moneyTag()).formatToParts(1000.5).find(p => p.type === 'group')?.value ??
    '';

// A lone "," or "." followed by exactly three digits is the locale's thousands mark when it is the group character.
function decimalText(compact: string, group: string): string {
    const comma = compact.indexOf(',');
    const dot = compact.indexOf('.');
    if (comma >= 0 && dot >= 0) {
        return comma < dot
            ? compact.replace(/,/g, '')
            : compact.replace(/\./g, '').replace(',', '.');
    }
    const mark = comma >= 0 ? ',' : dot >= 0 ? '.' : '';
    if (mark && mark === group && /^\d{1,3}[,.]\d{3}$/.test(compact))
        return compact.replace(mark, '');
    return compact.replace(',', '.');
}

// Plan lines hold integer grams; people type and read kilograms with up to three places.
export function parseKilograms(text: string, group: string = groupOf()): number | null {
    const cleaned = decimalText(text.replace(/\s/g, ''), group);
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
