import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';
import { type FindOptionsWhere, IsNull, LessThan, MoreThan, Not } from 'typeorm';

import { type ContractCloseReason, isDueForClosing } from './contract-close-rules';
import { ContractDependentRegistry } from './contract-dependent.registry';
import { openMovements } from './contract-open-movements';
import { localIsoDay } from './contract-term';
import { ContractCommitment } from './entities/contract-commitment.entity';
import { Contract } from './entities/contract.entity';

export const loggerCtx = 'ContractCloser';
const BATCH = 200;

export type CloseOutcome = 'finished' | 'blocked' | 'skipped';

export interface BlockedContract {
    contractId: number;
    reasons: ContractCloseReason[];
}

// Finishes contracts whose term ended without renewal; nothing is deleted (docs/contract-ownership.md).
@Injectable()
export class ContractCloserService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly dependents: ContractDependentRegistry,
    ) {}

    async run(
        ctx: RequestContext,
        today: string = localIsoDay(),
    ): Promise<Record<CloseOutcome | 'failed', number>> {
        const result = { finished: 0, blocked: 0, skipped: 0, failed: 0 };
        let after = 0;
        for (;;) {
            const rows = await this.connection.getRepository(ctx, Contract).find({
                select: { id: true },
                where: { ...this.due(today), id: MoreThan(after) },
                order: { id: 'ASC' },
                take: BATCH,
            });
            for (const row of rows) {
                after = Number(row.id);
                try {
                    result[await this.close(ctx, after, today)] += 1;
                } catch (error: unknown) {
                    result.failed += 1;
                    const stack = error instanceof Error ? error.stack : undefined;
                    Logger.error(
                        `Contract ${after} was not closed: ${String(error)}`,
                        loggerCtx,
                        stack,
                    );
                }
            }
            if (rows.length < BATCH) return result;
        }
    }

    close(ctx: RequestContext, contractId: number, today: string): Promise<CloseOutcome> {
        return withAggregateLock(this.connection, ctx, `contract:${contractId}`, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const contract = await repo.findOne({ where: { id: contractId } });
            if (!contract || !isDueForClosing(contract, today)) return 'skipped';
            const reasons = [
                ...(await openMovements(this.connection, tx, contract)),
                ...(await this.dependents.openReasons(tx, contract)),
            ];
            if (reasons.length > 0) {
                if (String(contract.closeBlockers) !== String(reasons)) {
                    contract.closeBlockers = reasons;
                    await repo.save(contract);
                }
                return 'blocked';
            }
            await this.closeCommitments(tx, contract);
            contract.finishedOn = contract.validTo;
            contract.closeBlockers = null;
            await repo.save(contract);
            return 'finished';
        });
    }

    // Contracts past their end that stay open, for the follow-up task; a system read without visibility scope.
    async blocked(
        ctx: RequestContext,
        page: { afterId?: number; take?: number; today?: string } = {},
    ): Promise<BlockedContract[]> {
        const rows = await this.connection.getRepository(ctx, Contract).find({
            where: {
                ...this.due(page.today ?? localIsoDay()),
                id: MoreThan(page.afterId ?? 0),
                closeBlockers: Not(IsNull()),
            },
            order: { id: 'ASC' },
            take: Math.min(page.take ?? BATCH, BATCH),
        });
        return rows.map(row => ({ contractId: Number(row.id), reasons: row.closeBlockers ?? [] }));
    }

    private due(today: string): FindOptionsWhere<Contract> {
        return {
            isActive: true,
            autoRenewal: false,
            finishedOn: IsNull(),
            validTo: LessThan(today),
        };
    }

    // Saved one by one so the change journal records each.
    private async closeCommitments(tx: RequestContext, contract: Contract): Promise<void> {
        const repo = this.connection.getRepository(tx, ContractCommitment);
        // unbounded-ok: at most 40 commitments per contract, enforced on write
        const open = await repo.find({
            where: { contractId: Number(contract.id), isActive: true, closedOn: IsNull() },
        });
        for (const commitment of open) {
            commitment.closedOn = contract.validTo;
            await repo.save(commitment);
        }
    }
}
