import type { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import type { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import type { PackagingPolicyService } from '@mivend/plugin-moq';

import type { ReservationAvailabilityService } from './reservation-availability.service';
import {
    ApprovalPendingError,
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from './reservation-errors';
import { findErpExportGaps, findMultiplicityViolations } from './reservation-preflight';

export interface ReservationGateDeps {
    connection: TransactionalConnection;
    availabilityService: ReservationAvailabilityService;
    counterpartyService: CounterpartyService;
    contractService: ContractService;
    packagingPolicyService: PackagingPolicyService;
}

// Plain string: the field belongs to the external approvals plugin, which depends on this one.
export async function assertApprovalOpen(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<void> {
    const order = await connection
        .getRepository(ctx, Order)
        .findOne({ where: { id: orderId }, select: ['id', 'customFields'] });
    const state = (order?.customFields as { approvalState?: string } | undefined)?.approvalState;
    if (state === 'AWAITING_APPROVAL') throw new ApprovalPendingError();
    if (state === 'NEEDS_MANAGER_DECISION') throw new ApprovalPendingError('APPROVAL_NOT_PASSED');
}

export async function loadReservableOrder(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Order> {
    const order = await connection.getRepository(ctx, Order).findOne({
        where: { id: orderId },
        relations: ['lines', 'lines.productVariant'],
    });
    if (!order) throw new OrderNotEligibleError('Order not found');
    if (order.customFields?.isExternal === true) {
        throw new OrderNotEligibleError('Orders from the ERP are managed there');
    }
    if (order.lines.length === 0) throw new OrderNotEligibleError('Order has no lines');
    if (order.state === 'Cancelled') throw new OrderNotEligibleError('Order is cancelled');
    return order;
}

// Pack size and ERP export data; returns the branch scope the allocation uses.
export async function assertOrderSellable(
    deps: ReservationGateDeps,
    ctx: RequestContext,
    order: Order,
): Promise<{ branchId: string | null; candidateLocationIds: string[] }> {
    // Defense in depth: same step as the moq OrderInterceptor (docs/order-flow.md).
    const violations = await findMultiplicityViolations(deps.packagingPolicyService, ctx, order);
    if (violations.length > 0) throw new InvalidMultiplicityError(violations);
    const branchId = order.customFields.branchId ?? null;
    const candidateLocationIds = branchId
        ? await deps.availabilityService.findBranchStockLocationIds(ctx, branchId)
        : [];
    const gaps = await findErpExportGaps(
        {
            connection: deps.connection,
            counterpartyService: deps.counterpartyService,
            contractService: deps.contractService,
        },
        ctx,
        order,
        candidateLocationIds,
    );
    if (gaps.missingCustomerId || gaps.missingContract || gaps.lines.length > 0) {
        throw new ErpExportDataMissingError(
            gaps.missingCustomerId,
            gaps.lines,
            gaps.missingContract,
        );
    }
    return { branchId, candidateLocationIds };
}
