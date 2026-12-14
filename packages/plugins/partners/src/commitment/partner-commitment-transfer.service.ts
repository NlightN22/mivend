import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractCommitment, sumDecimals } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import { findBounded, lockAggregates } from 'shared';
import { In, MoreThanOrEqual, Not } from 'typeorm';

import { todayIso } from '../date-today';
import { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import { commitmentLockKey, commitmentSetLockKey } from './partner-commitment.types';

// What happens to commitments when partners are merged or split; signed contract terms are never changed here.
@Injectable()
export class PartnerCommitmentTransferService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    // Call before reading or changing links, inside the structure transaction.
    async lock(ctx: RequestContext, partnerIds: number[]): Promise<void> {
        await lockAggregates(this.connection, ctx, partnerIds.map(commitmentSetLockKey));
        const rows = await findBounded(this.connection.getRepository(ctx, PartnerCommitment), {
            where: { partnerId: In(partnerIds), status: Not('cancelled') },
            order: { id: 'ASC' },
        });
        await lockAggregates(
            this.connection,
            ctx,
            rows.map(row => commitmentLockKey(Number(row.id))),
        );
    }

    // Merge: every commitment goes to the surviving partner and keeps its history.
    async moveAll(ctx: RequestContext, sourceId: number, targetId: number): Promise<string[]> {
        const repo = this.connection.getRepository(ctx, PartnerCommitment);
        const rows = await findBounded(repo, {
            where: { partnerId: sourceId },
            order: { id: 'ASC' },
        });
        const until = todayIso();
        for (const row of rows) {
            await repo.save(
                Object.assign(row, {
                    partnerId: targetId,
                    lineage: [...row.lineage, { partnerId: sourceId, until }],
                    version: row.version + 1,
                }),
            );
        }
        return rows.map(row => row.number);
    }

    // Split or move: parts in effect follow their counterparty; the source target stays and shows the gap.
    async carry(
        ctx: RequestContext,
        sourceId: number,
        targetId: number,
        counterpartyIds: number[],
    ): Promise<string[]> {
        const repo = this.connection.getRepository(ctx, PartnerCommitment);
        const partRepo = this.connection.getRepository(ctx, PartnerCommitmentPart);
        const sources = await findBounded(repo, {
            where: {
                partnerId: sourceId,
                status: 'effective',
                validTo: MoreThanOrEqual(todayIso()),
            },
            order: { id: 'ASC' },
        });
        const numbers: string[] = [];
        for (const source of sources) {
            const parts = await findBounded(partRepo, {
                where: {
                    partnerCommitmentId: Number(source.id),
                    counterpartyId: In(counterpartyIds),
                },
                order: { id: 'ASC' },
            });
            if (parts.length === 0) continue;
            const carried = await repo.save(
                new PartnerCommitment({
                    partnerId: targetId,
                    number: await this.numbering.next(ctx, 'partner-commitment'),
                    carriedFromNumber: source.number,
                    kind: source.kind,
                    scope: source.scope,
                    brandManufacturerId: source.brandManufacturerId,
                    productCategoryId: source.productCategoryId,
                    currency: source.currency,
                    target: sumDecimals(
                        parts.filter(p => p.parentPartId === null).map(p => p.target),
                    ),
                    mode: source.mode,
                    validFrom: source.validFrom,
                    validTo: source.validTo,
                    status: 'effective',
                    lineage: [],
                    version: 1,
                }),
            );
            await this.repoint(ctx, parts, Number(carried.id));
            await repo.save(Object.assign(source, { version: source.version + 1 }));
            numbers.push(carried.number);
        }
        return numbers;
    }

    private async repoint(
        ctx: RequestContext,
        parts: PartnerCommitmentPart[],
        commitmentId: number,
    ): Promise<void> {
        const partRepo = this.connection.getRepository(ctx, PartnerCommitmentPart);
        for (const part of parts) {
            await partRepo.save(Object.assign(part, { partnerCommitmentId: commitmentId }));
        }
        const signed = parts.flatMap(part => part.contractCommitmentId ?? []);
        if (signed.length === 0) return;
        const repo = this.connection.getRepository(ctx, ContractCommitment);
        const rows = await repo.find({ where: { id: In(signed) }, take: signed.length });
        for (const row of rows) {
            await repo.save(Object.assign(row, { partnerCommitmentId: commitmentId }));
        }
    }
}
