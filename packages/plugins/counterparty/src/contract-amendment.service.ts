import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, findBounded } from 'shared';

import { normalizeReason, type AmendmentDiff, type AmendmentType } from './contract-amendment';
import { ContractAmendment } from './entities/contract-amendment.entity';

export interface AmendmentInput extends AmendmentDiff {
    contractId: number;
    type: AmendmentType;
    effectiveFrom: string;
    reason?: string | null;
    batchUuid?: string | null;
}

// Insert and read only; no update or delete path exists (a database trigger enforces it too).
@Injectable()
export class ContractAmendmentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async append(tx: RequestContext, input: AmendmentInput): Promise<ContractAmendment> {
        const repo = this.connection.getRepository(tx, ContractAmendment);
        return repo.save(
            repo.create({
                number: await this.numbering.next(tx, 'contract-amendment'),
                contractId: input.contractId,
                effectiveFrom: input.effectiveFrom,
                type: input.type,
                beforeValues: input.beforeValues,
                afterValues: input.afterValues,
                reason: normalizeReason(input.type, input.reason),
                batchUuid: input.batchUuid ?? null,
                createdByAdministratorId: await this.administratorId(tx),
            }),
        );
    }

    listForContract(
        ctx: RequestContext,
        contractId: number | string,
    ): Promise<ContractAmendment[]> {
        return findBounded(this.connection.getRepository(ctx, ContractAmendment), {
            where: { contractId: Number(contractId) },
            order: { id: 'DESC' },
        });
    }

    private async administratorId(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            'SELECT id FROM administrator WHERE "userId" = $1 LIMIT 1',
            [ctx.activeUserId],
        );
        return rows[0] ? String(rows[0].id) : null;
    }
}
