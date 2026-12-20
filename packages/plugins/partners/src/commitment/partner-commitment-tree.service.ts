import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    assertValidCommitment,
    ContractEditService,
    sumDecimals,
    type Contract,
} from '@mivend/plugin-counterparty';
import { findBounded } from 'shared';

import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import type { TreeShare } from './partner-commitment-distribution';
import { PartnerCommitmentAccessService } from './partner-commitment-access.service';
import { PartnerCommitmentError } from './partner-commitment-errors';
import { PartnerCommitmentScopeService } from './partner-commitment-scope.service';
import {
    cleanScope,
    MAX_CONTRACT_PARTS,
    MAX_COUNTERPARTY_PARTS,
    scopeKey,
    type ContractPartInput,
    type CounterpartyPartInput,
} from './partner-commitment.types';

export interface PlannedContract extends ReturnType<typeof cleanScope> {
    key: string;
    contract: Contract;
    target: string;
    validFrom: string | null;
    validTo: string | null;
    counted: boolean;
}

export interface PlannedPart extends ReturnType<typeof cleanScope>, TreeShare {
    key: string;
    counterpartyId: number;
    contracts: PlannedContract[];
}

export const counterpartyKey = (counterpartyId: number, scope: string): string =>
    `${counterpartyId}|${scope}`;
export const contractKey = (parentKey: string, contractId: number, scope: string): string =>
    `${parentKey}|${contractId}|${scope}`;

// Stored rows keyed like the planned nodes, so an edit keeps the rows (and contract commitments) it did not move.
export function keyedRows(
    rows: readonly PartnerCommitmentPart[],
): Map<string, PartnerCommitmentPart> {
    const parents = new Map(rows.filter(r => r.parentPartId === null).map(r => [r.id, r]));
    return new Map(
        rows.flatMap(row => {
            const scope = scopeKey(row);
            if (row.parentPartId === null)
                return [[counterpartyKey(row.counterpartyId, scope), row] as const];
            const parent = parents.get(row.parentPartId);
            if (!parent || row.contractId === null) return [];
            const own = counterpartyKey(parent.counterpartyId, scopeKey(parent));
            return [[contractKey(own, row.contractId, scope), row] as const];
        }),
    );
}

export function storedInput(rows: readonly PartnerCommitmentPart[]): CounterpartyPartInput[] {
    return rows
        .filter(row => row.parentPartId === null)
        .map(part => ({
            ...cleanScope(part),
            counterpartyId: String(part.counterpartyId),
            target: part.target,
            contracts: rows
                .filter(row => row.parentPartId === part.id)
                .map(row => ({
                    ...cleanScope(row),
                    contractId: String(row.contractId),
                    target: row.target,
                    validFrom: row.validFrom,
                    validTo: row.validTo,
                })),
        }));
}

// Turns a requested tree into validated nodes; a part that no longer counts may only stay as it is.
@Injectable()
export class PartnerCommitmentTreeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly access: PartnerCommitmentAccessService,
        private readonly scopes: PartnerCommitmentScopeService,
        private readonly contracts: ContractEditService,
    ) {}

    rows(ctx: RequestContext, commitmentId: number): Promise<PartnerCommitmentPart[]> {
        return findBounded(this.connection.getRepository(ctx, PartnerCommitmentPart), {
            where: { partnerCommitmentId: commitmentId },
            order: { id: 'ASC' },
        });
    }

    async plan(
        ctx: RequestContext,
        header: PartnerCommitment,
        parts: readonly CounterpartyPartInput[],
        existing: readonly PartnerCommitmentPart[],
    ): Promise<PlannedPart[]> {
        const contractCount = parts.reduce((sum, part) => sum + part.contracts.length, 0);
        if (parts.length > MAX_COUNTERPARTY_PARTS || contractCount > MAX_CONTRACT_PARTS)
            throw new PartnerCommitmentError('tooMany');
        const linked = new Set(
            (await this.access.linksOf(ctx, header.partnerId))
                .filter(link => link.validTo === null)
                .map(link => link.counterpartyId),
        );
        const stored = keyedRows(existing);
        const planned: PlannedPart[] = [];
        for (const part of parts) {
            const counterpartyId = Number(part.counterpartyId);
            const scope = cleanScope(part);
            const key = counterpartyKey(counterpartyId, scopeKey(scope));
            if (planned.some(p => p.key === key)) throw new PartnerCommitmentError('duplicate');
            const counted = linked.has(counterpartyId);
            if (!counted && !unchanged(stored.get(key), part.target))
                throw new PartnerCommitmentError('notLinked');
            assertShape(header, scope, part.target);
            await this.scopes.assertNarrower(ctx, header, scope);
            const contracts: PlannedContract[] = [];
            for (const share of part.contracts) {
                const node = await this.planContract(ctx, header, key, counterpartyId, scope, {
                    share,
                    stored,
                });
                if (contracts.some(c => c.key === node.key))
                    throw new PartnerCommitmentError('duplicate');
                contracts.push(node);
            }
            const target = sumDecimals([part.target]);
            planned.push({ ...scope, key, counterpartyId, target, counted, contracts });
        }
        return planned;
    }

    private async planContract(
        ctx: RequestContext,
        header: PartnerCommitment,
        parentKey: string,
        counterpartyId: number,
        parentScope: ReturnType<typeof cleanScope>,
        input: { share: ContractPartInput; stored: Map<string, PartnerCommitmentPart> },
    ): Promise<PlannedContract> {
        const { share, stored } = input;
        const scope = cleanScope(share);
        const contract = await this.contracts.findVisible(ctx, share.contractId);
        if (!contract || Number(contract.counterpartyId) !== counterpartyId)
            throw new PartnerCommitmentError('wrongContract');
        const key = contractKey(parentKey, Number(contract.id), scopeKey(scope));
        const from = share.validFrom || header.validFrom;
        const to = share.validTo || header.validTo;
        const own = {
            validFrom: from === header.validFrom ? null : from,
            validTo: to === header.validTo ? null : to,
        };
        const node = {
            ...scope,
            ...own,
            key,
            contract,
            target: sumDecimals([share.target]),
            counted: contract.isActive,
        };
        if (!contract.isActive || contract.finishedOn) {
            if (!unchanged(stored.get(key), share.target))
                throw new PartnerCommitmentError('wrongContract');
            return node;
        }
        if (header.kind === 'amount' && contract.currency !== header.currency)
            throw new PartnerCommitmentError('currency');
        if (from < header.validFrom || to > header.validTo)
            throw new PartnerCommitmentError('period');
        assertShape(header, scope, share.target);
        await this.scopes.assertNarrower(ctx, parentScope, scope);
        assertValidCommitment(
            {
                ...scope,
                kind: header.kind,
                mode: header.mode,
                target: share.target,
                validFrom: from,
                validTo: to,
            },
            contract,
        );
        return node;
    }
}

const unchanged = (row: PartnerCommitmentPart | undefined, target: string): boolean =>
    !!row && sumDecimals([row.target]) === sumDecimals([target]);

function assertShape(
    header: PartnerCommitment,
    scope: ReturnType<typeof cleanScope>,
    target: string,
): void {
    assertValidCommitment(
        { ...scope, kind: header.kind, mode: header.mode, target },
        { validFrom: null, validTo: null },
    );
}
