import { Injectable } from '@nestjs/common';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { DeferredCreditAssessmentService } from '@mivend/plugin-deferred-payment';
import { Order, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { CREDIT_APPROVAL_TYPE } from '../types';
import type {
    ApprovalCauseAdapter,
    CauseVerdict,
    OpenApprovalRequest,
} from './approval-cause-adapter';

export const CREDIT_CAUSE_REMOVED_REASON =
    'Причина устранена: кредитный лимит не превышен, просрочки нет';

type Assessment = Awaited<ReturnType<DeferredCreditAssessmentService['assess']>>;

export function creditVerdict(assessment: Assessment): CauseVerdict {
    if (!assessment) return { remains: true, causes: ['unassessable'] };
    if (!assessment.limitControlled) return { remains: true, causes: ['not-limit-controlled'] };
    const causes = [
        ...(assessment.exceeded ? ['limit-exceeded'] : []),
        ...(assessment.overdue ? ['overdue'] : []),
    ];
    return causes.length > 0 ? { remains: true, causes } : { remains: false };
}

@Injectable()
export class CreditCauseAdapter implements ApprovalCauseAdapter {
    readonly approvalType = CREDIT_APPROVAL_TYPE;
    readonly cancelReason = CREDIT_CAUSE_REMOVED_REASON;

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly assessment: DeferredCreditAssessmentService,
    ) {}

    async evaluate(
        ctx: RequestContext,
        orderId: number,
        request: OpenApprovalRequest,
    ): Promise<CauseVerdict> {
        const credit = request.body.credit as { reason?: string } | undefined;
        if (credit?.reason === 'prepayment') return { remains: true, causes: ['prepayment'] };
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: orderId }, relations: ['customer'] });
        const counterparty = order?.customer
            ? await this.counterparties.getForCustomer(ctx, order.customer.id)
            : null;
        if (!order || !counterparty) return creditVerdict(null);
        return withAggregateLock(
            this.connection,
            ctx,
            `credit-exposure:${counterparty.id}`,
            async tx => creditVerdict(await this.assessment.assess(tx, order)),
        );
    }
}
