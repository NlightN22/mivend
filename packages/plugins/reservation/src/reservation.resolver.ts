import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import { Allow, Ctx, PaginatedList, Permission, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { Reservation } from './entities/reservation.entity';
import { ReservationReconciliationIssue } from './entities/reservation-reconciliation-issue.entity';
import { OrderContractOption, OrderContractService } from './order-contract.service';
import { OrderReadService } from './order-read.service';
import { ReservationAccessService } from './reservation-access.service';
import { ReservationAvailabilityService } from './reservation-availability.service';
import {
    OpenReservationReconciliationIssueListOptions,
    ReservationReconciliationIssueService,
} from './reservation-reconciliation-issue.service';
import { ReservationService } from './reservation.service';
import { ReservationTermReleaseService } from './term/reservation-term-release.service';

@Resolver()
export class ReservationResolver {
    constructor(
        private reservationService: ReservationService,
        private availabilityService: ReservationAvailabilityService,
        private reconciliationIssueService: ReservationReconciliationIssueService,
        private orderContractService: OrderContractService,
        private accessService: ReservationAccessService,
        private termRelease: ReservationTermReleaseService,
        private orderRead: OrderReadService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    async orderReservations(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<Reservation[]> {
        await this.accessService.findVisibleOrder(ctx, args.orderId, true);
        return this.reservationService.findForOrder(ctx, args.orderId);
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async orderContracts(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<OrderContractOption[]> {
        return this.orderRead.contracts(ctx, args.orderId);
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async availableStock(
        @Ctx() ctx: RequestContext,
        @Args() args: { productVariantId: ID; orderId?: ID },
    ): Promise<number> {
        if (args.orderId == null) {
            return this.availabilityService.getAvailableToPromise(ctx, args.productVariantId);
        }
        const order = await this.accessService.findVisibleOrder(ctx, args.orderId, true);
        const reservable = await this.availabilityService.getReservableBatch(
            ctx,
            [args.productVariantId],
            order.customFields?.branchId ?? null,
        );
        return reservable.get(String(args.productVariantId)) ?? 0;
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async openReservationReconciliationIssues(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: OpenReservationReconciliationIssueListOptions },
    ): Promise<PaginatedList<ReservationReconciliationIssue>> {
        return this.reconciliationIssueService.findOpen(ctx, args.options);
    }

    // Confirm (term/reservation-term.resolver.ts) and release share one permission.
    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission)
    async releaseOrderReservation(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<number> {
        await this.accessService.findVisibleOrder(ctx, args.orderId);
        return this.termRelease.release(ctx, args.orderId);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async setOrderContract(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID; contractId: string },
    ): Promise<OrderContractOption[]> {
        return this.orderContractService.set(ctx, args.orderId, args.contractId);
    }
}
