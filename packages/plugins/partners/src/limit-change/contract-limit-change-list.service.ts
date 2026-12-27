import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractEditService, CounterpartyService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import { ContractLimitChangeRequest } from '../entities/contract-limit-change-request.entity';
import type {
    ContractLimitChangeLine,
    StaleFact,
} from '../entities/contract-limit-change-request.entity';

export interface ContractLimitChangeView {
    id: string;
    number: string;
    status: string;
    counterpartyId: string;
    currency: string;
    justification: string;
    lines: MaskableLine[];
    statusReason: string | null;
    statusReasonCode: string | null;
    statusReasonFacts: StaleFact[] | null;
    createdAt: Date;
    decidedAt: Date | null;
}

const LIMIT = 50;

export type MaskableLine = {
    [K in keyof ContractLimitChangeLine]: K extends
        | 'currentLimit'
        | 'requestedLimit'
        | 'currentDebtDays'
        | 'requestedDebtDays'
        ? ContractLimitChangeLine[K] | null
        : ContractLimitChangeLine[K];
};

@Injectable()
export class ContractLimitChangeListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly edits: ContractEditService,
    ) {}

    async list(
        ctx: RequestContext,
        filter: { contractId?: string | null; counterpartyId?: string | null },
    ): Promise<ContractLimitChangeView[]> {
        const contract = filter.contractId
            ? await this.edits.findVisible(ctx, filter.contractId)
            : null;
        const counterpartyId = contract?.counterpartyId ?? filter.counterpartyId ?? null;
        if (!counterpartyId || (filter.contractId && !contract)) return [];
        if (!(await this.counterparties.findOneVisible(ctx, counterpartyId, true))) return [];
        const ids = contract
            ? (
                  await ctxQuery<Array<{ requestId: number }>>(
                      this.connection,
                      ctx,
                      `SELECT "requestId" FROM contract_limit_change_target WHERE "contractId" = $1 LIMIT 500`,
                      [contract.id],
                  )
              ).map(r => r.requestId)
            : null;
        if (ids?.length === 0) return [];
        const rows = await this.connection
            .getRepository(ctx, ContractLimitChangeRequest)
            .createQueryBuilder('r')
            .where('r.counterpartyId = :counterpartyId', { counterpartyId })
            .andWhere(ids ? 'r.id IN (:...ids)' : '1 = 1', { ids: ids ?? [] })
            .orderBy('r.id', 'DESC')
            .take(LIMIT)
            .getMany();
        return rows.map(r => ({
            id: r.uuid,
            number: r.number,
            status: r.status,
            counterpartyId: String(r.counterpartyId),
            currency: r.payload.currency,
            justification: r.payload.justification,
            lines: r.payload.lines,
            statusReason: r.statusReason,
            statusReasonCode: r.payload.stale?.code ?? null,
            statusReasonFacts: r.payload.stale?.facts ?? null,
            createdAt: r.createdAt,
            decidedAt: r.decidedAt,
        }));
    }
}
