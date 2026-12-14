import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import { keyedRows, type PlannedPart } from './partner-commitment-tree.service';

// Rows of an unmoved node are updated in place, so their contract commitments stay.
@Injectable()
export class PartnerCommitmentStoreService {
    constructor(private readonly connection: TransactionalConnection) {}

    async replace(
        ctx: RequestContext,
        commitmentId: number,
        plan: readonly PlannedPart[],
        existing: readonly PartnerCommitmentPart[],
    ): Promise<{ kept: PartnerCommitmentPart[]; removed: PartnerCommitmentPart[] }> {
        const repo = this.connection.getRepository(ctx, PartnerCommitmentPart);
        const stored = keyedRows(existing);
        const kept: PartnerCommitmentPart[] = [];
        const save = async (
            key: string,
            values: Omit<PartnerCommitmentPart, 'id' | 'contractCommitmentId'>,
        ): Promise<PartnerCommitmentPart> => {
            const row = stored.get(key);
            const saved = await repo.save(
                repo.create({
                    ...values,
                    id: row?.id,
                    contractCommitmentId: row?.contractCommitmentId ?? null,
                }),
            );
            kept.push(saved);
            return saved;
        };
        for (const part of plan) {
            const parent = await save(part.key, {
                partnerCommitmentId: commitmentId,
                parentPartId: null,
                counterpartyId: part.counterpartyId,
                contractId: null,
                scope: part.scope,
                brandManufacturerId: part.brandManufacturerId,
                productCategoryId: part.productCategoryId,
                target: part.target,
                validFrom: null,
                validTo: null,
            });
            for (const node of part.contracts) {
                await save(node.key, {
                    partnerCommitmentId: commitmentId,
                    parentPartId: parent.id,
                    counterpartyId: part.counterpartyId,
                    contractId: Number(node.contract.id),
                    scope: node.scope,
                    brandManufacturerId: node.brandManufacturerId,
                    productCategoryId: node.productCategoryId,
                    target: node.target,
                    validFrom: node.validFrom,
                    validTo: node.validTo,
                });
            }
        }
        const ids = new Set(kept.map(row => row.id));
        const removed = existing.filter(row => !ids.has(row.id));
        if (removed.length) await repo.remove(removed.map(row => repo.create(row)));
        return { kept, removed };
    }
}
