import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, withAggregateLock } from 'shared';

import { buildAmendmentDiff } from './contract-amendment';
import { ContractAmendmentService } from './contract-amendment.service';
import {
    assertValidCommitment,
    MAX_COMMITMENTS_PER_CONTRACT,
    sumDecimals,
    type CommitmentShape,
} from './contract-commitment';
import { ContractEditService } from './contract-edit.service';
import { localIsoDay } from './contract-term';
import { ContractCommitment } from './entities/contract-commitment.entity';
import type { Contract } from './entities/contract.entity';

export interface CommitmentCreateInput extends CommitmentShape {
    contractId: ID;
    reason?: string | null;
}

export interface CommitmentUpdateInput extends Partial<CommitmentShape> {
    id: ID;
    isActive?: boolean | null;
    reason?: string | null;
}

const TRACKED = [
    'kind',
    'scope',
    'brandManufacturerId',
    'productCategoryId',
    'target',
    'mode',
    'validFrom',
    'validTo',
    'isActive',
] as const;

const NOT_FOUND = 'Contract commitment not found';
const REFERENCE_SQL = {
    brandManufacturerId: [
        'manufacturer',
        `SELECT 1 FROM manufacturer WHERE "externalId" = $1 AND "isActive" = true`,
    ],
    productCategoryId: [
        'product category',
        `SELECT 1 FROM collection_translation WHERE slug = 'cat-' || $1`,
    ],
} as const;

const flat = (number: string, row: object): Record<string, unknown> =>
    Object.fromEntries(
        TRACKED.map(key => [
            `commitment.${number}.${key}`,
            (row as Record<string, unknown>)[key] ?? null,
        ]),
    );

// Every write holds the contract lock, so the count limit, the journal and the amendment stay consistent.
@Injectable()
export class ContractCommitmentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly numbering: NumberingService,
        private readonly amendments: ContractAmendmentService,
    ) {}

    async findVisible(ctx: RequestContext, id: ID): Promise<ContractCommitment | null> {
        const row = await this.connection
            .getRepository(ctx, ContractCommitment)
            .findOne({ where: { id } });
        return row && (await this.edits.findVisible(ctx, row.contractId)) ? row : null;
    }

    async create(
        ctx: RequestContext,
        input: CommitmentCreateInput,
        partnerCommitmentId: number | null = null,
    ): Promise<ContractCommitment> {
        const visible = await this.edits.findVisible(ctx, input.contractId);
        if (!visible) throw new UserInputError('Contract not found');
        return withAggregateLock(this.connection, ctx, `contract:${visible.id}`, async tx => {
            const contract = await this.lockedContract(tx, visible.id);
            assertValidCommitment(input, contract);
            await this.assertReferences(tx, input);
            const repo = this.connection.getRepository(tx, ContractCommitment);
            if (
                (await repo.count({ where: { contractId: Number(contract.id) } })) >=
                MAX_COMMITMENTS_PER_CONTRACT
            ) {
                throw new UserInputError(
                    `A contract holds at most ${MAX_COMMITMENTS_PER_CONTRACT} commitments`,
                );
            }
            const number = await this.numbering.next(tx, 'contract-commitment');
            const saved = await repo.save(
                repo.create({
                    number,
                    contractId: Number(contract.id),
                    kind: input.kind,
                    scope: input.scope,
                    brandManufacturerId: input.scope === 'brand' ? input.brandManufacturerId : null,
                    productCategoryId: input.scope === 'category' ? input.productCategoryId : null,
                    target: sumDecimals([input.target]),
                    mode: input.mode,
                    validFrom: input.validFrom ?? null,
                    validTo: input.validTo ?? null,
                    isActive: true,
                    partnerCommitmentId,
                }),
            );
            await this.amend(tx, contract, flat(number, {}), flat(number, saved), input.reason);
            return saved;
        });
    }

    async update(
        ctx: RequestContext,
        input: CommitmentUpdateInput,
        partnerCommitmentId: number | null = null,
    ): Promise<ContractCommitment> {
        const visible = await this.findVisible(ctx, input.id);
        if (!visible) throw new UserInputError(NOT_FOUND);
        return withAggregateLock(
            this.connection,
            ctx,
            `contract:${visible.contractId}`,
            async tx => {
                const contract = await this.lockedContract(tx, visible.contractId);
                const repo = this.connection.getRepository(tx, ContractCommitment);
                const row = await repo.findOne({ where: { id: visible.id } });
                if (!row) throw new UserInputError(NOT_FOUND);
                if (row.partnerCommitmentId && row.partnerCommitmentId !== partnerCommitmentId) {
                    throw new UserInputError(
                        'This commitment is a part of a partner commitment, change it there',
                    );
                }
                const before = flat(row.number, row);
                const previous = { ...row };
                Object.assign(row, definedOnly(input));
                row.brandManufacturerId = row.scope === 'brand' ? row.brandManufacturerId : null;
                row.productCategoryId = row.scope === 'category' ? row.productCategoryId : null;
                row.target = sumDecimals([row.target]);
                assertValidCommitment(row, contract);
                await this.assertReferences(tx, changedRefs(previous, row));
                const diff = buildAmendmentDiff(before, flat(row.number, row), Object.keys(before));
                if (!diff) return row;
                const saved = await repo.save(row);
                await this.amend(tx, contract, diff.beforeValues, diff.afterValues, input.reason);
                return saved;
            },
        );
    }

    private async lockedContract(tx: RequestContext, contractId: ID): Promise<Contract> {
        const contract = await this.edits.findVisible(tx, contractId);
        if (!contract) throw new UserInputError('Contract not found');
        await this.edits.writableCounterparty(tx, contract.counterpartyId);
        if (!contract.isActive || contract.finishedOn) {
            throw new UserInputError('The contract is terminated');
        }
        return contract;
    }

    private amend(
        tx: RequestContext,
        contract: Contract,
        beforeValues: Record<string, unknown>,
        afterValues: Record<string, unknown>,
        reason: string | null | undefined,
    ): Promise<unknown> {
        const diff = buildAmendmentDiff(beforeValues, afterValues, Object.keys(afterValues));
        return this.amendments.append(tx, {
            beforeValues: diff?.beforeValues ?? {},
            afterValues: diff?.afterValues ?? {},
            contractId: Number(contract.id),
            type: 'terms-change',
            effectiveFrom: localIsoDay(),
            reason,
        });
    }

    async assertReferences(
        ctx: RequestContext,
        refs: { brandManufacturerId?: string | null; productCategoryId?: string | null },
    ): Promise<void> {
        for (const key of ['brandManufacturerId', 'productCategoryId'] as const) {
            const value = refs[key];
            if (!value) continue;
            const [label, sql] = REFERENCE_SQL[key];
            const rows = await ctxQuery<unknown[]>(this.connection, ctx, `${sql} LIMIT 1`, [value]);
            if (rows.length === 0) throw new UserInputError(`Unknown ${label}: ${value}`);
        }
    }
}

const definedOnly = (input: CommitmentUpdateInput): Record<string, unknown> => {
    const picked: Record<string, unknown> = {};
    for (const key of TRACKED) {
        const value = (input as unknown as Record<string, unknown>)[key];
        if (value !== undefined && !(key === 'isActive' && value === null)) picked[key] = value;
    }
    return picked;
};

const changedRefs = (
    before: Pick<ContractCommitment, 'brandManufacturerId' | 'productCategoryId'>,
    after: ContractCommitment,
): { brandManufacturerId: string | null; productCategoryId: string | null } => ({
    brandManufacturerId:
        after.brandManufacturerId !== before.brandManufacturerId ? after.brandManufacturerId : null,
    productCategoryId:
        after.productCategoryId !== before.productCategoryId ? after.productCategoryId : null,
});
