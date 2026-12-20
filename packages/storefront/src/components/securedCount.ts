import { formatNumber } from '../i18n/format';

export const isShortSecured = (ordered: number, secured: number | null | undefined): boolean =>
    secured != null && secured < ordered;

// Quantities arrive in base units; a line sold in packs counts packs.
export const securedNumber = (value: number, ratio = 1): string =>
    formatNumber(Number((value / ratio).toFixed(2)));
