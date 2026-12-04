import {
    DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
    DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
} from 'shared';

// 'prepayment' is an order whose settled payments cover its total; 'deferred' is every other order.
export type ReservationTerms = 'prepayment' | 'deferred';

export interface ReservationCeiling {
    terms: ReservationTerms;
    days: number;
}

interface CeilingSettings {
    prepaymentMaxReservationDays?: number | null;
    deferredMaxReservationDays?: number | null;
}

export function ceilingFor(settings: CeilingSettings | null, prepaid: boolean): ReservationCeiling {
    return prepaid
        ? {
              terms: 'prepayment',
              days:
                  settings?.prepaymentMaxReservationDays ?? DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
          }
        : {
              terms: 'deferred',
              days: settings?.deferredMaxReservationDays ?? DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
          };
}

// The days an automatic reserve may hold: its own TTL, cut to the ceiling.
export function clampToCeiling(days: number, ceiling: ReservationCeiling): number {
    return Math.min(days, ceiling.days);
}
