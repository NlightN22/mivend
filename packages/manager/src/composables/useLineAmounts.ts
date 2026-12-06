import { useCurrency } from './useCurrency';
import { formatCount, parseCount } from '../utils/salesPlanCount';
import { minorToInputText, parseMajorToMinor } from '../utils/salesPlanAmounts';

export interface LineAmounts {
    // A stored line value as text: money in the portal currency, or a number of units.
    show: (value: number) => string;
    toInput: (value: number) => string;
    parse: (text: string) => number | null;
}

export function useLineAmounts(count: () => boolean): LineAmounts {
    const { formatMinorExact } = useCurrency();
    return {
        show: value => (count() ? formatCount(value) : formatMinorExact(value)),
        toInput: value => (count() ? String(value) : minorToInputText(value)),
        parse: text => (count() ? parseCount(text) : parseMajorToMinor(text)),
    };
}
