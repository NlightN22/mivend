import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { commitmentFigure, effectivePeriod, sumDecimals } from './contract-commitment';
import {
    ContractCommitmentConsumptionService,
    type CommitmentConsumption,
    type CommitmentSubject,
} from './contract-commitment-consumption.service';
import { ContractEditService } from './contract-edit.service';
import { CounterpartyService } from './counterparty.service';
import { ContractCommitment } from './entities/contract-commitment.entity';
import type { Contract } from './entities/contract.entity';

export interface CommitmentView extends ContractCommitment {
    currency: string | null;
    effectiveFrom: string | null;
    effectiveTo: string | null;
    consumption: CommitmentConsumption | { state: 'INACTIVE' | 'NOT_READ' };
}

export interface CommitmentTotal {
    kind: string;
    currency: string | null;
    commitmentCount: number;
    contractCount: number;
    target: string;
    consumed: string;
    remaining: string;
    percent: string;
}

export interface CounterpartyCommitments {
    totals: CommitmentTotal[];
    items: CommitmentView[];
    // True when an item could not be read (awaiting ERP, no term), so the totals miss it.
    incomplete: boolean;
}

@Injectable()
export class ContractCommitmentReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly counterparties: CounterpartyService,
        private readonly consumption: ContractCommitmentConsumptionService,
    ) {}

    async forContract(ctx: RequestContext, contractId: ID): Promise<CommitmentView[]> {
        const contract = await this.edits.findVisible(ctx, contractId, true);
        if (!contract) return [];
        const counterparty = await this.counterparties.findOneVisible(
            ctx,
            contract.counterpartyId,
            true,
        );
        return this.views(ctx, [contract], counterparty?.erpId ?? null);
    }

    async forCounterparty(
        ctx: RequestContext,
        counterpartyId: ID,
    ): Promise<CounterpartyCommitments> {
        const counterparty = await this.counterparties.findOneVisible(ctx, counterpartyId, true);
        if (!counterparty) return { totals: [], items: [], incomplete: false };
        const contracts = await this.edits.listForCounterparty(ctx, counterpartyId);
        const items = await this.views(ctx, contracts, counterparty.erpId ?? null);
        return summarize(items);
    }

    // Result of a write: the consumption is not read, so a down analytics service never fails a saved change.
    async describe(ctx: RequestContext, row: ContractCommitment): Promise<CommitmentView> {
        const contract = (await this.edits.findVisible(ctx, row.contractId, true)) as Contract;
        return withPeriod(row, contract, { state: 'NOT_READ' });
    }

    private async views(
        ctx: RequestContext,
        contracts: Contract[],
        counterpartyErpId: string | null,
    ): Promise<CommitmentView[]> {
        if (contracts.length === 0) return [];
        const rows = await findBounded(this.connection.getRepository(ctx, ContractCommitment), {
            where: { contractId: In(contracts.map(c => Number(c.id))) },
            order: { contractId: 'ASC', id: 'ASC' },
        });
        const byId = new Map(contracts.map(c => [Number(c.id), c]));
        const live = (row: ContractCommitment): boolean =>
            row.isActive && byId.get(row.contractId)?.isActive === true;
        const subjects: CommitmentSubject[] = rows.filter(live).map(commitment => ({
            commitment,
            contract: byId.get(commitment.contractId) as Contract,
            counterpartyErpId,
        }));
        const figures = await this.consumption.compute(ctx, subjects);
        return rows.map(row =>
            withPeriod(
                row,
                byId.get(row.contractId) as Contract,
                figures.get(String(row.id)) ?? { state: 'INACTIVE' },
            ),
        );
    }
}

function withPeriod(
    row: ContractCommitment,
    contract: Contract,
    consumption: CommitmentView['consumption'],
): CommitmentView {
    const period = effectivePeriod(row, contract);
    return Object.assign(row, {
        currency: contract.currency,
        effectiveFrom: period?.from ?? null,
        effectiveTo: period?.to ?? null,
        consumption,
    });
}

// Money of different currencies is never added: amount totals are per currency.
function summarize(items: CommitmentView[]): CounterpartyCommitments {
    const groups = new Map<string, CommitmentView[]>();
    let incomplete = false;
    for (const item of items) {
        if (item.consumption.state === 'INACTIVE' || item.consumption.state === 'NOT_READ')
            continue;
        if (item.consumption.state !== 'OK') {
            incomplete = true;
            continue;
        }
        const key = `${item.kind}|${item.kind === 'amount' ? (item.currency ?? '') : ''}`;
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const totals = [...groups.values()].map(list => {
        const target = sumDecimals(list.map(i => i.target));
        const consumed = sumDecimals(
            list.map(i => ('consumed' in i.consumption && i.consumption.consumed) || '0'),
        );
        return {
            kind: list[0].kind,
            currency: list[0].kind === 'amount' ? list[0].currency : null,
            commitmentCount: list.length,
            contractCount: new Set(list.map(i => i.contractId)).size,
            target,
            ...commitmentFigure(target, consumed),
        };
    });
    return { totals, items, incomplete };
}
