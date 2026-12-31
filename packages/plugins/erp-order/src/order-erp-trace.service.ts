import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import {
    ErpCancelFacts,
    ErpTraceKind,
    OrderErpTraceEntry,
} from './entities/order-erp-trace-entry.entity';

// Single write point of the ERP reversal trace. The latest entry is read under the per-order lock, so a replayed or
// concurrent state adds no row: cancelled follows anything but cancelled, restored only follows cancelled.
@Injectable()
export class OrderErpTraceService {
    constructor(private connection: TransactionalConnection) {}

    recordCancelled(
        ctx: RequestContext,
        orderId: number | string,
        facts: ErpCancelFacts,
        occurredAt: Date | null,
    ): Promise<boolean> {
        return this.record(
            ctx,
            orderId,
            'cancelled',
            facts,
            occurredAt,
            last => last !== 'cancelled',
        );
    }

    recordRestored(
        ctx: RequestContext,
        orderId: number | string,
        statusCode: string,
        occurredAt: Date | null,
    ): Promise<boolean> {
        return this.record(
            ctx,
            orderId,
            'restored',
            { statusCode },
            occurredAt,
            last => last === 'cancelled',
        );
    }

    async list(ctx: RequestContext, orderId: number | string): Promise<OrderErpTraceEntry[]> {
        return findBounded(this.connection.getRepository(ctx, OrderErpTraceEntry), {
            where: { orderId: orderId as number },
            order: { id: 'ASC' },
        });
    }

    static noteActive(entries: OrderErpTraceEntry[]): boolean {
        const last = entries[entries.length - 1];
        return last?.kind === 'restored' && last.dismissedAt === null;
    }

    // True when this call dismissed an open note; a repeat or a missing note changes nothing.
    async dismiss(
        ctx: RequestContext,
        orderId: number | string,
        administratorId: number,
    ): Promise<boolean> {
        const id = orderId;
        return withAggregateLock(this.connection, ctx, lockKey(id), async txCtx => {
            const repo = this.connection.getRepository(txCtx, OrderErpTraceEntry);
            const last = await repo.findOne({
                where: { orderId: id as number },
                order: { id: 'DESC' },
            });
            if (!last || last.kind !== 'restored' || last.dismissedAt !== null) return false;
            await repo.update(last.id, {
                dismissedAt: new Date(),
                dismissedByAdministratorId: administratorId,
            });
            return true;
        });
    }

    private record(
        ctx: RequestContext,
        orderId: number | string,
        kind: ErpTraceKind,
        facts: OrderErpTraceEntry['facts'],
        occurredAt: Date | null,
        allowed: (last: ErpTraceKind | undefined) => boolean,
    ): Promise<boolean> {
        const id = orderId;
        return withAggregateLock(this.connection, ctx, lockKey(id), async txCtx => {
            const repo = this.connection.getRepository(txCtx, OrderErpTraceEntry);
            const last = await repo.findOne({
                where: { orderId: id as number },
                order: { id: 'DESC' },
            });
            if (!allowed(last?.kind)) return false;
            await repo.insert({
                uuid: randomUUID(),
                orderId: id as number,
                kind,
                facts,
                occurredAt: occurredAt ?? new Date(),
                dismissedAt: null,
                dismissedByAdministratorId: null,
            });
            return true;
        });
    }
}

const lockKey = (orderId: number | string): string => `order-erp-trace:${orderId}`;
