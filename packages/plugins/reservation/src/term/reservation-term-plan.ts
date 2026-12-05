import { ID } from '@vendure/common/lib/shared-types';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { findBounded, withSavepoint } from 'shared';
import { Not } from 'typeorm';

import { ReservationTermRequest } from '../entities/reservation-term-request.entity';
import { Reservation } from '../entities/reservation.entity';
import type { SoftReservationService } from '../soft-reservation.service';
import { loggerCtx } from '../types';
import { planExtension, totalDaysFrom } from './reservation-term-dates';
import { MAX_TOTAL_DAYS, RESERVATION_TERM_ERRORS } from './reservation-term.types';

export function termError(code: string, message: string): GraphQLError {
    return new GraphQLError(message, { extensions: { code } });
}

export function assertTotal(totalDays: number): void {
    if (totalDays > MAX_TOTAL_DAYS) {
        throw termError(
            RESERVATION_TERM_ERRORS.tooLong,
            `The whole reservation cannot be described as longer than ${MAX_TOTAL_DAYS} days`,
        );
    }
}

export function activeRows(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Reservation[]> {
    return findBounded(connection.getRepository(ctx, Reservation), {
        where: { orderId: String(orderId), status: 'active' },
    });
}

export async function hasOpenTermRequest(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<boolean> {
    const open = await connection
        .getRepository(ctx, ReservationTermRequest)
        .count({ where: { orderId: String(orderId), status: 'submitted' } });
    return open > 0;
}

// A short soft hold while the confirmation waits; failing to take it never fails the filing.
export async function holdWhileWaiting(
    connection: TransactionalConnection,
    softReservations: SoftReservationService,
    ctx: RequestContext,
    orderId: ID,
): Promise<void> {
    try {
        await withSavepoint(connection, ctx, () => softReservations.softReserveOrder(ctx, orderId));
    } catch (error) {
        Logger.warn(`Soft hold of order ${orderId} failed: ${String(error)}`, loggerCtx);
    }
}

// Survives release and re-reserve; the internal soft hold is not a reserve.
export async function firstReservedAt(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Date | null> {
    const row = await connection.getRepository(ctx, Reservation).findOne({
        where: { orderId: String(orderId), creationMethod: Not('soft-hold') },
        order: { reservedAt: 'ASC' },
    });
    return row?.reservedAt ?? null;
}

export interface ExtensionFacts {
    requestedDays: number;
    totalDays: number;
    currentExpiresAt: Date;
    targetExpiresAt: Date;
}

// The facts of a later end date of the order's active reservation; refuses what cannot be asked.
export async function planFor(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
    newEndDate: string,
): Promise<ExtensionFacts> {
    const active = await activeRows(connection, ctx, orderId);
    if (active.length === 0) {
        throw termError(
            RESERVATION_TERM_ERRORS.noReservation,
            'This order has no active reservation',
        );
    }
    const current = new Date(Math.max(...active.map(row => row.expiresAt.getTime())));
    const plan = planExtension(current, newEndDate, new Date());
    if (!plan) {
        throw termError(
            RESERVATION_TERM_ERRORS.badDate,
            'The new end date must be after today and after the current end date',
        );
    }
    const first = (await firstReservedAt(connection, ctx, orderId))!;
    const totalDays = totalDaysFrom(first, plan.targetExpiresAt);
    assertTotal(totalDays);
    return {
        requestedDays: plan.addedDays,
        totalDays,
        currentExpiresAt: current,
        targetExpiresAt: plan.targetExpiresAt,
    };
}
