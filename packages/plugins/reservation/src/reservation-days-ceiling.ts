import { GraphQLError } from 'graphql';
import { UserInputError } from '@vendure/core';
import {
    DEFAULT_DEFERRED_MAX_RESERVATION_DAYS,
    DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS,
} from 'shared';

// 'prepayment' is an order whose settled payments cover its total; 'deferred' is every other order.
export type ReservationTerms = 'prepayment' | 'deferred';

export const RESERVATION_CEILING_EXCEEDED_CODE = 'RESERVATION_CEILING_EXCEEDED';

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

export function assertWithinCeiling(totalDays: number, ceiling: ReservationCeiling): void {
    if (totalDays > ceiling.days) {
        throw new UserInputError(
            `A reservation for a ${ceiling.terms} order cannot exceed ${ceiling.days} days (requested ${totalDays})`,
        );
    }
}

// The code lets the portal show the same text in both languages.
export function assertExtensionWithinCeiling(totalDays: number, ceiling: ReservationCeiling): void {
    if (totalDays > ceiling.days) {
        throw new GraphQLError(
            `A reservation for a ${ceiling.terms} order cannot exceed ${ceiling.days} days (requested ${totalDays}). A longer extension needs an approval, which is requested through the approvals service.`,
            { extensions: { code: RESERVATION_CEILING_EXCEEDED_CODE, ceilingDays: ceiling.days } },
        );
    }
}

// The days an automatic reserve may hold: its own TTL, cut to the ceiling.
export function clampToCeiling(days: number, ceiling: ReservationCeiling): number {
    return Math.min(days, ceiling.days);
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days from the reservation's creation to the given expiry; ms drift between the two stamps is rounded away.
export function totalDaysUntil(createdAt: Date, expiresAt: Date, additionalDays = 0): number {
    return Math.round((expiresAt.getTime() - createdAt.getTime()) / DAY_MS) + additionalDays;
}
