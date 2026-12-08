import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { randomUUID } from 'crypto';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';
import {
    ApprovalRequest,
    ApprovalRequestService,
    ApprovalStepDecision,
} from '@mivend/plugin-approval-workflow';

import { CreditTermApplyService } from './credit-term-apply.service';
import { CreditTermRequestPort } from './credit-term-request.port';
import { Counterparty } from './entities/counterparty.entity';
import { CreditTermRequest } from './entities/credit-term-request.entity';
import { CounterpartyService } from './counterparty.service';
import { NumberingService } from '@mivend/plugin-numbering';

export const WITHIN_LIMIT_REQUEST_TYPE = 'creditTermApproval';
export const ESCALATED_REQUEST_TYPE = 'creditTermApprovalEscalated';

export interface CreditTermRequestInput {
    counterpartyErpId: string;
    requestedExtraDays: number;
    requestedAmount?: number | null;
    justification: string;
}

interface CreditTermPayload {
    counterpartyErpId: string;
    requestedExtraDays: number;
    requestedAmount: number | null;
    justification: string;
}

export interface CreditTermRequestResult {
    id: string;
    number: string;
    status: string;
}

export interface CreditTermExtensionView extends CreditTermRequestResult {
    counterpartyErpId: string;
    counterpartyName?: string | null;
    currentTermDays: number;
    requestedExtraDays: number;
    requestedAmount: number | null;
    justification: string;
    statusReason: string | null;
    createdAt: Date;
    decidedAt: Date | null;
}

// New requests are decided by the approvals service; the two internal types remain only for rows filed before.
@Injectable()
export class CreditTermService {
    constructor(
        private connection: TransactionalConnection,
        private counterpartyService: CounterpartyService,
        private accessScope: AccessScopeService,
        private approvalRequestService: ApprovalRequestService,
        private apply: CreditTermApplyService,
        private port: CreditTermRequestPort,
        private numbering: NumberingService,
    ) {}

    async requestExtension(
        ctx: RequestContext,
        input: CreditTermRequestInput,
    ): Promise<CreditTermRequestResult> {
        if (!ctx.userHasPermissions([CustomPermission.RequestCreditTermApproval.Permission])) {
            throw new ForbiddenError();
        }
        if (!input.justification || input.justification.trim().length === 0) {
            throw new UserInputError(
                'justification is required to request a credit-term extension',
            );
        }
        if (input.requestedExtraDays <= 0) {
            throw new UserInputError('requestedExtraDays must be positive');
        }
        const initiatorErpId = await this.accessScope.getActorErpId(ctx);
        if (!initiatorErpId) {
            throw new UserInputError(
                'Your account has no ERP id, so a term extension cannot be sent for approval',
            );
        }
        const found = await this.counterpartyService.findByErpId(ctx, input.counterpartyErpId);
        // A counterparty outside the caller's scope answers like a missing one (#263).
        const counterparty =
            found && (await this.counterpartyService.findOneVisible(ctx, found.id));
        if (!counterparty) {
            throw new UserInputError(`Counterparty not found: erpId=${input.counterpartyErpId}`);
        }
        const request = await this.create(ctx, input, counterparty, initiatorErpId);
        await this.port.enqueue(ctx, Number(request.id));
        return { id: request.uuid, number: request.number, status: request.status };
    }

    // Writes the request row without sending anything; the dev seed uses it directly.
    async create(
        ctx: RequestContext,
        input: CreditTermRequestInput,
        counterparty: Counterparty,
        initiatorErpId: string,
    ): Promise<CreditTermRequest> {
        return this.connection.getRepository(ctx, CreditTermRequest).save(
            new CreditTermRequest({
                uuid: randomUUID(),
                number: await this.numbering.next(ctx, 'credit-term-request'),
                version: 1,
                status: 'submitted',
                counterpartyErpId: counterparty.erpId,
                initiatorErpId,
                payload: {
                    requestedExtraDays: input.requestedExtraDays,
                    requestedAmount: input.requestedAmount ?? null,
                    currentTermDays: counterparty.paymentDelayDays,
                    justification: input.justification,
                },
            }),
        );
    }

    async list(ctx: RequestContext, counterpartyErpId: string): Promise<CreditTermExtensionView[]> {
        const found = await this.counterpartyService.findByErpId(ctx, counterpartyErpId);
        const visible = found && (await this.counterpartyService.findOneVisible(ctx, found.id));
        if (!visible) return [];
        const rows = await this.connection.getRepository(ctx, CreditTermRequest).find({
            where: { counterpartyErpId },
            order: { id: 'DESC' },
            take: 50,
        });
        return rows.map(r => ({
            id: r.uuid,
            number: r.number,
            status: r.status,
            counterpartyErpId: r.counterpartyErpId,
            currentTermDays: r.payload.currentTermDays,
            requestedExtraDays: r.payload.requestedExtraDays,
            requestedAmount: r.payload.requestedAmount,
            justification: r.payload.justification,
            statusReason: r.statusReason,
            createdAt: r.createdAt,
            decidedAt: r.decidedAt,
        }));
    }

    // The engine stays domain-agnostic: this service composes the counterparty effect on top of it.
    async decideAndApply(
        ctx: RequestContext,
        requestId: ID,
        decision: ApprovalStepDecision,
        comment?: string,
    ): Promise<ApprovalRequest> {
        const request = await this.approvalRequestService.decide(ctx, requestId, decision, comment);
        if (
            request.status === 'approved' &&
            (request.requestType === WITHIN_LIMIT_REQUEST_TYPE ||
                request.requestType === ESCALATED_REQUEST_TYPE)
        ) {
            const payload = JSON.parse(request.payload) as CreditTermPayload;
            await this.apply.applyExtension(
                ctx,
                payload.counterpartyErpId,
                payload.requestedExtraDays,
                String(request.id),
            );
        }
        return request;
    }
}
