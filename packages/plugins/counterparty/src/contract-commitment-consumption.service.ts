import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import {
    commitmentFigure,
    effectivePeriod,
    sumDecimals,
    type CommitmentFigure,
} from './contract-commitment';
import { ContractConsumptionPort, type ConsumptionRequest } from './contract-consumption.port';
import type { ContractCommitment } from './entities/contract-commitment.entity';
import type { Contract } from './entities/contract.entity';

export type ConsumptionState = 'OK' | 'AWAITING_ERP' | 'NO_TERM';

export interface CommitmentConsumption extends Partial<CommitmentFigure> {
    state: ConsumptionState;
}

export interface CommitmentSubject {
    commitment: ContractCommitment;
    contract: Contract;
    counterpartyErpId: string | null;
}

// A contract without an ERP id has no shipments yet; a missing term has no period. Both say so, neither reads as zero.
function unreadable(subject: CommitmentSubject): ConsumptionState | null {
    if (!subject.contract.erpId || !subject.counterpartyErpId) return 'AWAITING_ERP';
    return effectivePeriod(subject.commitment, subject.contract) ? null : 'NO_TERM';
}

@Injectable()
export class ContractCommitmentConsumptionService {
    constructor(private readonly port: ContractConsumptionPort) {}

    // Keyed by commitment id. A failure of the source throws: there is no silent zero.
    async compute(
        ctx: RequestContext,
        subjects: readonly CommitmentSubject[],
    ): Promise<Map<string, CommitmentConsumption>> {
        const result = new Map<string, CommitmentConsumption>();
        const asked: CommitmentSubject[] = [];
        for (const subject of subjects) {
            const state = unreadable(subject);
            if (state) result.set(String(subject.commitment.id), { state });
            else asked.push(subject);
        }
        if (asked.length === 0) return result;
        const figures = await this.port.fetch(
            ctx,
            asked.map(subject => requestOf(subject)),
        );
        for (const subject of asked) {
            const { commitment, contract } = subject;
            const own = figures.get(commitment.uuid) ?? [];
            // Amounts of other currencies are never added to the contract currency.
            const consumed =
                commitment.kind === 'amount'
                    ? sumDecimals(
                          own.filter(f => f.currency === contract.currency).map(f => f.amount),
                      )
                    : sumDecimals(own.map(f => f.quantity));
            result.set(String(commitment.id), {
                state: 'OK',
                ...commitmentFigure(commitment.target, consumed),
            });
        }
        return result;
    }
}

export function requestOf({
    commitment,
    contract,
    counterpartyErpId,
}: CommitmentSubject): ConsumptionRequest {
    const period = effectivePeriod(commitment, contract);
    return {
        key: commitment.uuid,
        counterpartyErpId: counterpartyErpId as string,
        contractErpId: contract.erpId as string,
        organizationId: contract.organizationId,
        from: (period as { from: string }).from,
        to: (period as { to: string }).to,
        manufacturerId: commitment.scope === 'brand' ? commitment.brandManufacturerId : null,
        productCategoryId: commitment.scope === 'category' ? commitment.productCategoryId : null,
    };
}
