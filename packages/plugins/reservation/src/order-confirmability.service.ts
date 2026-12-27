import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ContractService, CounterpartyService } from '@mivend/plugin-counterparty';
import { PackagingPolicyService } from '@mivend/plugin-moq';

import { OrderChecksService } from './order-checks.service';
import { ReservationAccessService } from './reservation-access.service';
import { ReservationAvailabilityService } from './reservation-availability.service';
import {
    findApprovalBlock,
    findEligibilityBlocks,
    findOrderForReserve,
    findSellabilityGaps,
    isReserveSettled,
    type ReservationGateDeps,
} from './reservation-gates';
import { findMultiplicityViolations } from './reservation-preflight';
import { activeRows, hasOpenTermRequest } from './term/reservation-term-plan';
import type { OrderConfirmBlocker, OrderConfirmability } from './order-confirmability.types';

// What `confirmOrder` would refuse or ignore for the caller, from the same gates and with no writes (docs/order-flow.md).
@Injectable()
export class OrderConfirmabilityService {
    constructor(
        private connection: TransactionalConnection,
        private access: ReservationAccessService,
        private accessScope: AccessScopeService,
        private availabilityService: ReservationAvailabilityService,
        private counterpartyService: CounterpartyService,
        private contractService: ContractService,
        private packagingPolicyService: PackagingPolicyService,
        private orderChecks: OrderChecksService,
    ) {}

    async forOrder(ctx: RequestContext, orderId: ID): Promise<OrderConfirmability> {
        const visible = await this.access.findVisibleOrder(ctx, orderId, true);
        const reasons = await this.blockers(ctx, visible.id);
        return { allowed: reasons.length === 0, reasons };
    }

    private async blockers(ctx: RequestContext, orderId: ID): Promise<OrderConfirmBlocker[]> {
        const reasons: OrderConfirmBlocker[] = [];
        const approval = await findApprovalBlock(this.connection, ctx, orderId);
        if (approval) reasons.push(approval);
        const order = await findOrderForReserve(this.connection, ctx, orderId);
        if (!order) return reasons;
        // Not a reserve gate: an order registered in the ERP is managed there, staff are not offered a confirm.
        const fields = order.customFields as {
            erpOrderId?: string | null;
            erpRegistrationStatus?: string | null;
        };
        if (fields.erpOrderId || fields.erpRegistrationStatus) reasons.push('ERP_REGISTERED');
        // An already reserved order is only stamped by a confirmation: no other gate applies.
        if ((await activeRows(this.connection, ctx, orderId)).length > 0) return reasons;
        const ineligible = findEligibilityBlocks(order);
        if (ineligible.length > 0) return [...reasons, ...ineligible];
        if (isReserveSettled(order)) return [...reasons, 'ALREADY_PROCESSED'];

        const hold = await this.orderChecks.previewHold(ctx, String(order.id));
        if (hold) reasons.push(hold === 'held' ? 'HELD_BY_CHECKS' : 'CHECKS_UNAVAILABLE');
        const deps: ReservationGateDeps = {
            connection: this.connection,
            availabilityService: this.availabilityService,
            counterpartyService: this.counterpartyService,
            contractService: this.contractService,
            packagingPolicyService: this.packagingPolicyService,
        };
        const violations = await findMultiplicityViolations(
            this.packagingPolicyService,
            ctx,
            order,
        );
        if (violations.length > 0) reasons.push('INVALID_MULTIPLICITY');
        const { gaps } = await findSellabilityGaps(deps, ctx, order);
        if (gaps.missingCustomerId) reasons.push('ERP_COUNTERPARTY_MISSING');
        if (gaps.missingContract) reasons.push('ERP_CONTRACT_MISSING');
        if (gaps.lines.length > 0) reasons.push('ERP_LINE_DATA_MISSING');
        if (await hasOpenTermRequest(this.connection, ctx, orderId)) {
            reasons.push('TERM_REQUEST_OPEN');
        }
        if (!(await this.accessScope.getActorErpId(ctx))) reasons.push('NO_ERP_USER');
        return reasons;
    }
}
