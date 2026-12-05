import { randomUUID } from 'crypto';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';

import { Reservation } from './entities/reservation.entity';
import { pickLocationWithMostFreeStock } from './reservation-location-picker';
import { ReservationCreationMethod } from './types';

export interface AllocationParams {
    branchId: string | null;
    reservationDays: number;
    trigger: ReservationCreationMethod;
    administratorId?: ID;
    // A soft hold is internal: other status, holds for minutes instead of days.
    soft?: { holdMinutes: number; until?: Date };
}

async function nextGeneration(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderLineId: string,
    stockLocationId: string,
): Promise<number> {
    const result = await connection
        .getRepository(ctx, Reservation)
        .createQueryBuilder('r')
        .select('MAX(r.reservationGeneration)', 'max')
        .where('r.orderLineId = :orderLineId', { orderLineId })
        .andWhere('r.stockLocationId = :stockLocationId', { stockLocationId })
        .getRawOne<{ max: number | null }>();
    return (result?.max ?? 0) + 1;
}

export function holdExpiry(now: Date, params: AllocationParams): Date {
    if (params.soft?.until) return params.soft.until;
    const ms = params.soft
        ? params.soft.holdMinutes * 60 * 1000
        : params.reservationDays * 24 * 60 * 60 * 1000;
    return new Date(now.getTime() + ms);
}

export interface StockShortfall {
    orderLineId: string;
    productVariantId: string;
    required: number;
    available: number;
}

// Reserves the free part of each line at its best location (locking stock); a short line is reported, not refused.
export async function allocateReservationRows(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    order: Order,
    candidateLocationIds: string[],
    params: AllocationParams,
): Promise<{ rows: Reservation[]; shortfalls: StockShortfall[] }> {
    const reservationRepo = connection.getRepository(txCtx, Reservation);
    const shortfalls: StockShortfall[] = [];
    const now = new Date();
    const expiresAt = holdExpiry(now, params);
    const rows: Reservation[] = [];
    const heldByVariant = new Map<string, Map<string, number>>();

    for (const line of order.lines) {
        const held = heldByVariant.get(String(line.productVariantId)) ?? new Map();
        const { stockLocationId, available: bestAvailable } = await pickLocationWithMostFreeStock(
            connection,
            txCtx,
            line.productVariantId,
            candidateLocationIds,
            { lock: true, held, ownLineIds: order.lines.map(l => l.id) },
        );

        const reserved = Math.min(line.quantity, Math.max(bestAvailable, 0));
        if (reserved < line.quantity) {
            shortfalls.push({
                orderLineId: String(line.id),
                productVariantId: String(line.productVariantId),
                required: line.quantity,
                available: Math.max(bestAvailable, 0),
            });
        }
        if (reserved === 0) continue;

        const generation = await nextGeneration(
            connection,
            txCtx,
            String(line.id),
            stockLocationId,
        );
        held.set(stockLocationId, (held.get(stockLocationId) ?? 0) + reserved);
        heldByVariant.set(String(line.productVariantId), held);
        rows.push(
            reservationRepo.create({
                orderId: String(order.id),
                orderLineId: String(line.id),
                productVariantId: String(line.productVariantId),
                stockLocationId,
                branchId: params.branchId,
                quantity: reserved,
                status: params.soft ? ('soft' as const) : ('active' as const),
                reservedAt: now,
                expiresAt,
                releasedAt: null,
                reservationGeneration: generation,
                creationMethod: params.trigger,
                confirmedByAdministratorId: params.administratorId
                    ? String(params.administratorId)
                    : null,
                erpOperationId: randomUUID(),
                erpConfirmedAt: null,
            }),
        );
    }
    return { rows, shortfalls };
}
