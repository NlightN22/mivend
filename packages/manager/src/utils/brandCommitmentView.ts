import type { BrandCommitment } from '../api/counterpartyBrandCommitments';
import {
    FULFILMENT_VARIANTS,
    type FulfilmentBadgeVariant,
    type FulfilmentKey,
} from './commitmentFulfilment';

export interface BrandCommitmentView {
    key: FulfilmentKey;
    variant: FulfilmentBadgeVariant;
    percent: number | null;
}

// UNKNOWN (unread, stale, not evaluated) reads as "no data" and never as on plan.
export function brandCommitmentView(
    row: Pick<BrandCommitment, 'worstState' | 'worstRatio'>,
): BrandCommitmentView {
    const key: FulfilmentKey =
        row.worstState in FULFILMENT_VARIANTS ? (row.worstState as FulfilmentKey) : 'NO_DATA';
    return {
        key,
        variant: FULFILMENT_VARIANTS[key],
        percent: row.worstRatio === null ? null : Math.round(Number(row.worstRatio) * 100),
    };
}

export function formatBrandAmount(
    value: string,
    kind: string,
    currency: string,
    locale: string,
): string {
    const number = Number(value);
    return kind === 'amount' && currency
        ? new Intl.NumberFormat(locale, {
              style: 'currency',
              currency,
              currencyDisplay: 'narrowSymbol',
          }).format(number)
        : new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(number);
}
