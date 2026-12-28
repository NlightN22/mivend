import { useCurrency } from './useCurrency';
import { formatCount, parseCount } from '../utils/salesPlanCount';
import { minorToInputText, parseMajorToMinor } from '../utils/salesPlanAmounts';
import { formatKilograms, gramsToInputText, parseKilograms } from '../utils/salesPlanWeight';

export interface LineAmounts {
    // A stored line value as text: money in the portal currency, a number of units, or kilograms from grams.
    show: (value: number) => string;
    toInput: (value: number) => string;
    parse: (text: string) => number | null;
}

export function useLineAmounts(
    count: () => boolean,
    weight: () => boolean = () => false,
): LineAmounts {
    const { formatMinorExact } = useCurrency();
    return {
        show: value =>
            weight()
                ? formatKilograms(value)
                : count()
                  ? formatCount(value)
                  : formatMinorExact(value),
        toInput: value =>
            weight() ? gramsToInputText(value) : count() ? String(value) : minorToInputText(value),
        parse: text =>
            weight() ? parseKilograms(text) : count() ? parseCount(text) : parseMajorToMinor(text),
    };
}
