import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { PartnerCreditChangeRequest } from '../entities/partner-credit-change-request.entity';
import type { PartnerCreditStaleFact } from '../entities/partner-credit-change-request.entity';
import { Partner } from '../entities/partner.entity';
import { entityId } from '../entity-id';
import { canSeePartner } from '../partner-rules';
import { PartnerScopeService } from '../partner-scope.service';

export interface PartnerCreditChangeView {
    id: string;
    number: string;
    status: string;
    partnerId: string;
    currency: string;
    justification: string;
    currentAmount: string | null;
    requestedAmount: string | null;
    currentTermDays: number | null;
    requestedTermDays: number | null;
    statusReason: string | null;
    statusReasonCode: string | null;
    statusReasonFacts: PartnerCreditStaleFact[] | null;
    createdAt: Date;
    decidedAt: Date | null;
}

const LIMIT = 50;

export function toPartnerCreditChangeView(r: PartnerCreditChangeRequest): PartnerCreditChangeView {
    const { payload } = r;
    return {
        id: r.uuid,
        number: r.number,
        status: r.status,
        partnerId: String(r.partnerId),
        currency: payload.currency,
        justification: payload.justification,
        currentAmount: payload.currentAmount,
        requestedAmount: payload.requestedAmount,
        currentTermDays: payload.currentTermDays,
        requestedTermDays: payload.requestedTermDays,
        statusReason: r.statusReason,
        statusReasonCode: payload.stale?.code ?? null,
        statusReasonFacts: payload.stale?.facts ?? null,
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
    };
}

@Injectable()
export class PartnerCreditChangeListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
    ) {}

    // A partner outside the scope answers an empty list, like a missing one.
    async list(ctx: RequestContext, partnerId: string): Promise<PartnerCreditChangeView[]> {
        const id = entityId(partnerId);
        const partner = await this.connection
            .getRepository(ctx, Partner)
            .findOne({ where: { id }, select: ['id', 'responsibleAdministratorId'] });
        if (!partner) return [];
        if (!canSeePartner(await this.scopes.resolve(ctx), partner.responsibleAdministratorId)) {
            return [];
        }
        const rows = await this.connection
            .getRepository(ctx, PartnerCreditChangeRequest)
            .find({ where: { partnerId: id }, order: { id: 'DESC' }, take: LIMIT });
        return rows.map(toPartnerCreditChangeView);
    }
}
