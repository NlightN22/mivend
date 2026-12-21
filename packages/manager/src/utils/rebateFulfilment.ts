import { formatKilograms, formatMoney } from '../i18n/format';

export const FULFILMENT_METRIC = 'commitment-fulfilment';
// The only step of a fulfilment scale, in percent of the commitment.
export const FULFILMENT_THRESHOLD = 100;

// A commitment figure: minor units of money, or kilograms.
export const commitmentAmount = (kind: string, value: number, currency: string): string =>
    kind === 'weight' ? formatKilograms(value) : formatMoney(value, currency);
