import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ContractCommitment,
    ContractCommitmentService,
    ContractEditService,
    sumDecimals,
} from '@mivend/plugin-counterparty';

import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';

// Signs, changes and ends the contract commitments of a commitment in effect; contracts are locked in id order.
@Injectable()
export class PartnerCommitmentMaterializeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly commitments: ContractCommitmentService,
        private readonly contracts: ContractEditService,
    ) {}

    async sync(
        ctx: RequestContext,
        header: PartnerCommitment,
        kept: PartnerCommitmentPart[],
        removed: PartnerCommitmentPart[],
        reason: string | null | undefined,
    ): Promise<void> {
        const work = [
            ...kept.map(row => ({ row, end: false })),
            ...removed.map(row => ({ row, end: true })),
        ]
            .filter(item => item.row.contractId !== null)
            .sort((a, b) => (a.row.contractId as number) - (b.row.contractId as number));
        for (const { row, end } of work) {
            const contract = await this.contracts.findVisible(ctx, row.contractId as number);
            // A terminated contract takes no writes; its commitment already reads as inactive.
            if (!contract?.isActive || contract.finishedOn) continue;
            if (end) await this.end(ctx, header, row, reason);
            else await this.sign(ctx, header, row, reason);
        }
    }

    private async end(
        ctx: RequestContext,
        header: PartnerCommitment,
        row: PartnerCommitmentPart,
        reason: string | null | undefined,
    ): Promise<void> {
        if (row.contractCommitmentId === null) return;
        await this.commitments.update(
            ctx,
            { id: row.contractCommitmentId, isActive: false, reason },
            Number(header.id),
        );
    }

    private async sign(
        ctx: RequestContext,
        header: PartnerCommitment,
        row: PartnerCommitmentPart,
        reason: string | null | undefined,
    ): Promise<void> {
        const terms = {
            target: trimmed(row.target),
            mode: header.mode,
            validFrom: row.validFrom ?? header.validFrom,
            validTo: row.validTo ?? header.validTo,
        };
        if (row.contractCommitmentId === null) {
            const created = await this.commitments.create(
                ctx,
                {
                    ...terms,
                    contractId: row.contractId as number,
                    kind: header.kind,
                    scope: row.scope,
                    brandManufacturerId: row.brandManufacturerId,
                    productCategoryId: row.productCategoryId,
                    reason,
                },
                Number(header.id),
            );
            row.contractCommitmentId = Number(created.id);
            await this.connection.getRepository(ctx, PartnerCommitmentPart).save(row);
            return;
        }
        const current = await this.connection
            .getRepository(ctx, ContractCommitment)
            .findOne({ where: { id: row.contractCommitmentId } });
        const same =
            current &&
            sumDecimals([current.target]) === sumDecimals([terms.target]) &&
            current.validFrom === terms.validFrom &&
            current.validTo === terms.validTo;
        if (same) return;
        await this.commitments.update(
            ctx,
            { ...terms, id: row.contractCommitmentId, reason },
            Number(header.id),
        );
    }
}

// An amount takes at most two fraction digits, a stored numeric carries three.
const trimmed = (value: string): string =>
    value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
