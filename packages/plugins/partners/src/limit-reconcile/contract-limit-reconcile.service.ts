import { randomUUID } from 'crypto';

import { Injectable } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Contract,
    ContractAmendmentService,
    ContractVersionedEvent,
    localIsoDay,
} from '@mivend/plugin-counterparty';
import { ctxQuery, withAggregateLock } from 'shared';

import { ContractLimitReconcileLog } from '../entities/contract-limit-reconcile-log.entity';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import { BROKEN_CHAIN_SQL, DIVERGED_CONTRACTS_SQL } from './contract-limit-reconcile.sql';

export const RECONCILE_REASON = 'Restored after the ERP changed the limit or term';
export const DEFAULT_MAX_PER_RUN = 100;

interface DivergedRow {
    id: number;
    uuid: string;
    intendedVersion: number;
    creditLimit: string | null;
    debtDaysLimit: number | null;
    intendedCreditLimit: string | null;
    intendedDebtDaysLimit: number | null;
}

interface ChainRow {
    partnerId: number;
    creditLimitAmount: string | null;
    creditTermDays: number | null;
    limitSum: string;
    maxDays: number | null;
}

export interface RestoredContract {
    contractId: number;
    contractUuid: string;
    observedLimit: string | null;
    observedDebtDays: number | null;
    restoredLimit: string | null;
    restoredDebtDays: number | null;
}

export interface RaisedPartner {
    partnerId: number;
    limitFrom: string | null;
    limitTo: string | null;
    termDaysFrom: number | null;
    termDaysTo: number | null;
}

export interface ReconcileReport {
    runId: string;
    live: boolean;
    capped: boolean;
    contracts: RestoredContract[];
    partners: RaisedPartner[];
}

// Owner 2026-12-26: mivend's value wins; what the ERP echoed otherwise is restored and sent back, never the other way round.
@Injectable()
export class ContractLimitReconcileService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly amendments: ContractAmendmentService,
        private readonly eventBus: EventBus,
        private readonly log: PartnerStructureLogService,
    ) {}

    async run(
        ctx: RequestContext,
        options: { live: boolean; maxPerRun?: number },
    ): Promise<ReconcileReport> {
        const max = options.maxPerRun ?? DEFAULT_MAX_PER_RUN;
        const report: ReconcileReport = {
            runId: randomUUID(),
            live: options.live,
            capped: false,
            contracts: [],
            partners: [],
        };
        const diverged = await ctxQuery<DivergedRow[]>(
            this.connection,
            ctx,
            DIVERGED_CONTRACTS_SQL,
            [max + 1],
        );
        report.capped = diverged.length > max;
        for (const row of diverged.slice(0, max)) {
            const restored = options.live
                ? await this.restore(ctx, row.id, report.runId)
                : this.preview(row);
            if (restored) report.contracts.push(restored);
        }
        const broken = await ctxQuery<ChainRow[]>(this.connection, ctx, BROKEN_CHAIN_SQL, [
            max + 1,
        ]);
        report.capped = report.capped || broken.length > max;
        for (const row of broken.slice(0, max)) {
            const raised = options.live ? await this.raisePartner(ctx, row.partnerId) : plan(row);
            if (raised) report.partners.push(raised);
        }
        return report;
    }

    private preview(row: DivergedRow): RestoredContract {
        return {
            contractId: row.id,
            contractUuid: row.uuid,
            observedLimit: row.creditLimit,
            observedDebtDays: row.debtDaysLimit,
            restoredLimit: row.intendedCreditLimit ?? row.creditLimit,
            restoredDebtDays: row.intendedDebtDaysLimit ?? row.debtDaysLimit,
        };
    }

    // Under the contract lock the divergence is judged again on the stored row, so a contract changed meanwhile is left alone.
    private restore(
        ctx: RequestContext,
        contractId: number,
        runId: string,
    ): Promise<RestoredContract | null> {
        return withAggregateLock(this.connection, ctx, `contract:${contractId}`, async tx => {
            const [row] = await ctxQuery<DivergedRow[]>(
                this.connection,
                tx,
                DIVERGED_CONTRACTS_SQL.replace(
                    'WHERE k."isActive"',
                    'WHERE k.id = $2 AND k."isActive"',
                ),
                [1, contractId],
            );
            if (!row) return null;
            const repo = this.connection.getRepository(tx, Contract);
            const contract = await repo.findOneOrFail({ where: { id: contractId } });
            const restored = this.preview(row);
            const before: Record<string, unknown> = {};
            const after: Record<string, unknown> = {};
            if (row.intendedCreditLimit !== null) {
                before.creditLimit = contract.creditLimit;
                after.creditLimit = row.intendedCreditLimit;
                contract.creditLimit = row.intendedCreditLimit;
            }
            if (row.intendedDebtDaysLimit !== null) {
                before.debtDaysLimit = contract.debtDaysLimit;
                after.debtDaysLimit = row.intendedDebtDaysLimit;
                contract.debtDaysLimit = row.intendedDebtDaysLimit;
            }
            contract.version += 1;
            contract.creditChangeVersion = contract.version;
            const saved = await repo.save(contract);
            await this.amendments.append(tx, {
                contractId,
                type: 'limit-change',
                effectiveFrom: localIsoDay(),
                beforeValues: before,
                afterValues: after,
                reason: RECONCILE_REASON,
            });
            await this.connection.getRepository(tx, ContractLimitReconcileLog).save({
                runId,
                contractId,
                contractUuid: saved.uuid,
                intendedVersion: row.intendedVersion,
                observedLimit: row.creditLimit,
                observedDebtDays: row.debtDaysLimit,
                restoredLimit: restored.restoredLimit,
                restoredDebtDays: restored.restoredDebtDays,
                sentVersion: saved.version,
            });
            this.eventBus.publish(new ContractVersionedEvent(tx, saved.uuid, saved.version));
            return restored;
        });
    }

    // The partner figure rises to cover its counterparties (owner decision: never lower the contracts below it).
    private raisePartner(ctx: RequestContext, partnerId: number): Promise<RaisedPartner | null> {
        return withAggregateLock(
            this.connection,
            ctx,
            `contract-limit-partner:${partnerId}`,
            async tx => {
                const [row] = await ctxQuery<ChainRow[]>(
                    this.connection,
                    tx,
                    BROKEN_CHAIN_SQL.replace(
                        "WHERE p.status = 'active'",
                        "WHERE p.id = $2 AND p.status = 'active'",
                    ),
                    [1, partnerId],
                );
                if (!row) return null;
                const raised = plan(row);
                await ctxQuery(
                    this.connection,
                    tx,
                    `UPDATE partner SET "creditLimitAmount" = $2::numeric, "creditTermDays" = $3, "updatedAt" = now() WHERE id = $1`,
                    [partnerId, raised.limitTo, raised.termDaysTo],
                );
                await this.log.record(tx, {
                    operation: 'credit-change',
                    reason: `Raised to cover its counterparties: limit ${raised.limitFrom ?? 'empty'} -> ${raised.limitTo ?? 'empty'}, term days ${raised.termDaysFrom ?? 'empty'} -> ${raised.termDaysTo ?? 'empty'}`,
                    partnerIds: [partnerId],
                    counterpartyIds: [],
                    details: {
                        creditLimitFrom: raised.limitFrom,
                        creditLimitTo: raised.limitTo,
                        creditTermDaysFrom: raised.termDaysFrom,
                        creditTermDaysTo: raised.termDaysTo,
                    },
                });
                return raised;
            },
        );
    }
}

function plan(row: ChainRow): RaisedPartner {
    const lowAmount =
        row.creditLimitAmount !== null && Number(row.creditLimitAmount) < Number(row.limitSum);
    const lowTerm =
        row.creditTermDays !== null && row.maxDays !== null && row.creditTermDays < row.maxDays;
    return {
        partnerId: row.partnerId,
        limitFrom: row.creditLimitAmount,
        limitTo: lowAmount ? row.limitSum : row.creditLimitAmount,
        termDaysFrom: row.creditTermDays,
        termDaysTo: lowTerm ? row.maxDays : row.creditTermDays,
    };
}
