import { UserInputError } from '@vendure/core';
import {
    DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
    DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
} from 'shared';

export type ReservationTerms = 'prepayment' | 'deferred';

export interface ReservationCeiling {
    terms: ReservationTerms;
    days: number;
}

interface CeilingSettings {
    prepaymentMaxReservationDays?: number | null;
    deferredMaxReservationDays?: number | null;
}

export function ceilingFor(
    settings: CeilingSettings | null,
    limitControlled: boolean,
): ReservationCeiling {
    return limitControlled
        ? {
              terms: 'deferred',
              days: settings?.deferredMaxReservationDays ?? DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
          }
        : {
              terms: 'prepayment',
              days:
                  settings?.prepaymentMaxReservationDays ?? DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
          };
}

export function assertWithinCeiling(totalDays: number, ceiling: ReservationCeiling): void {
    if (totalDays > ceiling.days) {
        throw new UserInputError(
            `A reservation for a ${ceiling.terms} order cannot exceed ${ceiling.days} days (requested ${totalDays})`,
        );
    }
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days from the reservation's creation to the given expiry; ms drift between the two stamps is rounded away.
export function totalDaysUntil(createdAt: Date, expiresAt: Date, additionalDays = 0): number {
    return Math.round((expiresAt.getTime() - createdAt.getTime()) / DAY_MS) + additionalDays;
}
