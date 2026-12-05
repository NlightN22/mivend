import type { ID } from '@vendure/common/lib/shared-types';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import type { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import type { PackagingPolicyService } from '@mivend/plugin-moq';

import type { ReservationAvailabilityService } from './reservation-availability.service';
import {
    ApprovalPendingError,
    type ApprovalBlockCode,
    ErpExportDataMissingError,
    InvalidMultiplicityError,
    OrderNotEligibleError,
} from './reservation-errors';
import {
    findErpExportGaps,
    findMultiplicityViolations,
    type ErpExportGaps,
} from './reservation-preflight';

export interface ReservationGateDeps {
    connection: TransactionalConnection;
    availabilityService: ReservationAvailabilityService;
    counterpartyService: CounterpartyService;
    contractService: ContractService;
    packagingPolicyService: PackagingPolicyService;
}

// Plain string: the field belongs to the external approvals plugin, which depends on this one.
export async function findApprovalBlock(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<ApprovalBlockCode | null> {
    // No `select`: TypeORM silently skips an embedded `customFields` named in it.
    const order = await connection.getRepository(ctx, Order).findOne({ where: { id: orderId } });
    const state = (order?.customFields as { approvalState?: string } | undefined)?.approvalState;
    if (state === 'AWAITING_APPROVAL') return 'APPROVAL_PENDING';
    if (state === 'NEEDS_MANAGER_DECISION') return 'APPROVAL_NOT_PASSED';
    return null;
}

export async function assertApprovalOpen(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<void> {
    const block = await findApprovalBlock(connection, ctx, orderId);
    if (block) throw new ApprovalPendingError(block);
}

const ELIGIBILITY_MESSAGES = {
    EXTERNAL_ORDER: 'Orders from the ERP are managed there',
    NO_LINES: 'Order has no lines',
    CANCELLED: 'Order is cancelled',
} as const;

export type OrderEligibilityBlock = keyof typeof ELIGIBILITY_MESSAGES;

export function findEligibilityBlocks(order: Order): OrderEligibilityBlock[] {
    const blocks: OrderEligibilityBlock[] = [];
    if (order.customFields?.isExternal === true) blocks.push('EXTERNAL_ORDER');
    if (order.lines.length === 0) blocks.push('NO_LINES');
    if (order.state === 'Cancelled') blocks.push('CANCELLED');
    return blocks;
}

export function findOrderForReserve(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Order | null> {
    return connection.getRepository(ctx, Order).findOne({
        where: { id: orderId },
        relations: ['lines', 'lines.productVariant'],
    });
}

export async function loadReservableOrder(
    connection: TransactionalConnection,
    ctx: RequestContext,
    orderId: ID,
): Promise<Order> {
    const order = await findOrderForReserve(connection, ctx, orderId);
    if (!order) throw new OrderNotEligibleError('Order not found');
    const [block] = findEligibilityBlocks(order);
    if (block) throw new OrderNotEligibleError(ELIGIBILITY_MESSAGES[block]);
    return order;
}

// RESERVED without active rows is an order that got no stock: it must not grab stock after its send.
export function isReserveSettled(order: Order): boolean {
    return order.customFields?.reservationState === 'RESERVED';
}

export async function findSellabilityGaps(
    deps: ReservationGateDeps,
    ctx: RequestContext,
    order: Order,
): Promise<{ branchId: string | null; candidateLocationIds: string[]; gaps: ErpExportGaps }> {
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
    return { branchId, candidateLocationIds, gaps };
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
    const { branchId, candidateLocationIds, gaps } = await findSellabilityGaps(deps, ctx, order);
    if (gaps.missingCustomerId || gaps.missingContract || gaps.lines.length > 0) {
        throw new ErpExportDataMissingError(
            gaps.missingCustomerId,
            gaps.lines,
            gaps.missingContract,
        );
    }
    return { branchId, candidateLocationIds };
}
