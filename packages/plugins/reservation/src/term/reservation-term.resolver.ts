import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, ForbiddenError, Permission, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderConfirmabilityService } from '../order-confirmability.service';
import type { OrderConfirmability } from '../order-confirmability.types';
import { ReservationTermRequest } from '../entities/reservation-term-request.entity';
import { Reservation } from '../entities/reservation.entity';
import { ReservationAccessService } from '../reservation-access.service';
import { ReservationFailureService } from '../reservation-failure.service';
import { ReservationEndsService } from './reservation-ends.service';
import { ReservationTermService } from './reservation-term.service';

@Resolver()
export class ReservationTermResolver {
    constructor(
        private terms: ReservationTermService,
        private ends: ReservationEndsService,
        private access: ReservationAccessService,
        private failures: ReservationFailureService,
        private confirmability: OrderConfirmabilityService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    orderConfirmability(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderConfirmability> {
        return this.confirmability.forOrder(ctx, args.orderId);
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async orderReservationTermRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<ReservationTermRequest[]> {
        await this.access.findVisibleOrder(ctx, args.orderId, true);
        return this.terms.findForOrder(ctx, args.orderId);
    }

    @Query()
    @Allow(Permission.ReadOrder)
    orderReservationEnds(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderIds: ID[] },
    ): Promise<Array<{ orderId: string; endsAt: Date }>> {
        return this.ends.forOrders(ctx, args.orderIds);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission)
    async confirmOrder(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; reservationDays: number; justification?: string | null },
    ): Promise<Reservation[]> {
        await this.access.findVisibleOrder(ctx, args.orderId);
        try {
            return await this.terms.requestConfirm(
                ctx,
                args.orderId,
                args.reservationDays,
                args.justification,
            );
        } catch (error) {
            throw await this.failures.toStaffError(ctx, error);
        }
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async extendOrderReservation(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; newEndDate: string; justification: string },
    ): Promise<ReservationTermRequest> {
        await this.access.findVisibleOrder(ctx, args.orderId);
        try {
            return await this.terms.requestExtension(
                ctx,
                args.orderId,
                args.newEndDate,
                args.justification,
            );
        } catch (error) {
            throw await this.failures.toStaffError(ctx, error);
        }
    }

    // Each kind needs the right its filing needs.
    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission, Permission.UpdateOrder)
    async resendReservationTermRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { requestId: ID },
    ): Promise<ReservationTermRequest> {
        const request = await this.terms.findOne(ctx, args.requestId);
        await this.access.findVisibleOrder(ctx, request.orderId);
        const needed =
            request.kind === 'confirm'
                ? CustomPermission.ConfirmOrder.Permission
                : Permission.UpdateOrder;
        if (!ctx.userHasPermissions([needed])) throw new ForbiddenError();
        try {
            return await this.terms.resend(ctx, args.requestId);
        } catch (error) {
            throw await this.failures.toStaffError(ctx, error);
        }
    }
}
