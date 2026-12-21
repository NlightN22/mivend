import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    Order,
    ProductVariant,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { GraphQLError } from 'graphql';
import { Logger } from '@nestjs/common';
import { NotificationSender } from '@mivend/plugin-notification';
import { In } from 'typeorm';

import {
    describeReservationFailure,
    isExpectedReservationError,
    REASON_LABEL,
    variantIdsOf,
} from './reservation-failure';
import type { ReservationFailure } from './reservation-failure';
import { ApprovalPendingError } from './reservation-errors';
import { notifyReservationRefused } from './reservation-failure-notice';
import { OrderManagerService } from './reminders/order-manager.service';
import { loggerCtx } from './types';

// Staff-visible reason for a failed automatic reserve (#199). Cleared by ReservationService when
// any reserve succeeds (setOrderReservationState -> RESERVED).
@Injectable()
export class ReservationFailureService {
    constructor(
        private connection: TransactionalConnection,
        private sender: NotificationSender,
        private managers: OrderManagerService,
    ) {}

    // A partial customFields update: only these three columns are written, never the whole entity
    // (docs/concurrency.md; an unhydrated Order must not go through save()).
    async describe(ctx: RequestContext, error: unknown): Promise<ReservationFailure> {
        const ids = variantIdsOf(error);
        const variants = ids.length
            ? await this.connection
                  .getRepository(ctx, ProductVariant)
                  .find({ where: { id: In(ids) }, select: ['id', 'sku'] })
            : [];
        return describeReservationFailure(error, new Map(variants.map(v => [String(v.id), v.sku])));
    }

    // The manual confirm shows the same reason and lines the order page shows for an automatic
    // failure; anything that is not an expected domain error is rethrown untouched.
    async toStaffError(ctx: RequestContext, error: unknown): Promise<Error> {
        if (error instanceof ApprovalPendingError) {
            return new GraphQLError(error.message, { extensions: { code: error.approvalCode } });
        }
        if (!isExpectedReservationError(error)) return error as Error;
        const failure = await this.describe(ctx, error);
        return new UserInputError(`${REASON_LABEL[failure.reason]}: ${failure.detail}`);
    }

    async record(ctx: RequestContext, orderId: ID, error: unknown): Promise<void> {
        const failure = await this.describe(ctx, error);
        const customFields = {
            reservationFailureReason: failure.reason,
            reservationFailureDetail: failure.detail,
            reservationFailedAt: new Date(),
        };
        await this.connection.getRepository(ctx, Order).update(orderId, { customFields });
        if (!isExpectedReservationError(error)) return;
        try {
            // Callers come with or without a transaction; nested this is a savepoint of theirs.
            await this.connection.withTransaction(ctx, txCtx =>
                notifyReservationRefused(
                    this.connection,
                    this.sender,
                    this.managers,
                    txCtx,
                    String(orderId),
                    failure,
                ),
            );
        } catch (notifyError) {
            Logger.error(
                `Refusal notification for order ${String(orderId)} failed: ${(notifyError as Error).message}`,
                undefined,
                loggerCtx,
            );
        }
    }
}
