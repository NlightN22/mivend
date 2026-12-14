import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Contract } from '@mivend/plugin-counterparty';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import type { PartnerCommitment } from '../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../entities/partner-commitment-part.entity';
import { PartnerCommitmentAccessService } from './partner-commitment-access.service';
import { isUnderDistributed } from './partner-commitment-distribution';
import { overlapsOf } from './partner-commitment-overlap';

export interface CommitmentWarnings {
    overlapsNumbers: string[];
    underDistributed: boolean | null;
}

export type WarnedCommitment = PartnerCommitment & { warnings?: CommitmentWarnings | null };

@Injectable()
export class PartnerCommitmentWarningService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly access: PartnerCommitmentAccessService,
    ) {}

    async attach(
        ctx: RequestContext,
        partnerId: number,
        rows: PartnerCommitment[],
    ): Promise<WarnedCommitment[]> {
        const effective = rows.filter(row => row.status === 'effective');
        const under = await this.underDistributed(ctx, partnerId, effective);
        return rows.map(row =>
            Object.assign(row, {
                warnings: {
                    overlapsNumbers: overlapsOf(row, rows),
                    underDistributed:
                        row.status === 'effective' ? (under.get(Number(row.id)) ?? null) : false,
                },
            }),
        );
    }

    // Left out (hidden) when a counterparty of the tree or of the partner is not visible.
    private async underDistributed(
        ctx: RequestContext,
        partnerId: number,
        rows: readonly PartnerCommitment[],
    ): Promise<Map<number, boolean>> {
        const result = new Map<number, boolean>();
        if (rows.length === 0) return result;
        const links = await this.access.linksOf(ctx, partnerId);
        const open = new Set(links.filter(l => l.validTo === null).map(l => l.counterpartyId));
        for (const header of rows) {
            const parts = await findBounded(
                this.connection.getRepository(ctx, PartnerCommitmentPart),
                { where: { partnerCommitmentId: Number(header.id) }, order: { id: 'ASC' } },
            );
            const ids = [
                ...new Set([
                    ...links.map(l => l.counterpartyId),
                    ...parts.map(p => p.counterpartyId),
                ]),
            ];
            if ((await this.access.visibleCounterparties(ctx, ids)).size !== ids.length) continue;
            const live = await this.liveContracts(
                ctx,
                parts.flatMap(p => p.contractId ?? []),
            );
            const tree = parts
                .filter(part => part.parentPartId === null)
                .map(part => ({
                    target: part.target,
                    counted: open.has(part.counterpartyId),
                    contracts: parts
                        .filter(child => child.parentPartId === part.id)
                        .map(child => ({
                            target: child.target,
                            counted: live.has(child.contractId as number),
                        })),
                }));
            result.set(Number(header.id), isUnderDistributed(header.target, tree));
        }
        return result;
    }

    private async liveContracts(ctx: RequestContext, ids: number[]): Promise<Set<number>> {
        if (ids.length === 0) return new Set();
        const rows = await this.connection.getRepository(ctx, Contract).find({
            where: { id: In(ids), isActive: true },
            take: ids.length,
        });
        return new Set(rows.map(row => Number(row.id)));
    }
}
