import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';
import { MoreThan } from 'typeorm';

import { isDueForAutoRenewal } from './contract-auto-renew-rules';
import { autoRenewalAllowedSql, noAutoRenewalContractTypes } from './contract-credit-types';
import { ContractRenewalService } from './contract-renewal.service';
import { localIsoDay } from './contract-term';
import { Contract } from './entities/contract.entity';

export const AUTO_RENEWAL_TERM_MONTHS = 12;
const loggerCtx = 'ContractAutoRenew';
const BATCH = 200;
const REASON = 'Automatic renewal: the refusal notice date passed';

export type AutoRenewOutcome = 'renewed' | 'held' | 'skipped';

// Extends a renewing contract by one term once its last refusal day has passed (docs/contract-ownership.md).
@Injectable()
export class ContractAutoRenewService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly renewal: ContractRenewalService,
    ) {}

    async run(
        ctx: RequestContext,
        today: string = localIsoDay(),
    ): Promise<Record<AutoRenewOutcome | 'failed', number>> {
        const result = { renewed: 0, held: 0, skipped: 0, failed: 0 };
        let after = 0;
        for (;;) {
            const rows = await this.connection
                .getRepository(ctx, Contract)
                .createQueryBuilder('c')
                .select('c.id', 'id')
                .where('c.isActive = true AND c.autoRenewal = true AND c.finishedOn IS NULL')
                .andWhere('c.validTo IS NOT NULL AND c.renewalNoticeDays IS NOT NULL')
                .andWhere(autoRenewalAllowedSql('c'))
                .andWhere('c.validTo >= :today', { today })
                .andWhere(`c."validTo"::date - c."renewalNoticeDays" < :today::date`, { today })
                .andWhere({ id: MoreThan(after) })
                .orderBy('c.id', 'ASC')
                .limit(BATCH)
                .getRawMany<{ id: number }>();
            for (const row of rows) {
                after = Number(row.id);
                try {
                    result[await this.renewOne(ctx, after, today)] += 1;
                } catch (error: unknown) {
                    result.failed += 1;
                    const stack = error instanceof Error ? error.stack : undefined;
                    Logger.error(`Contract ${after} failed: ${String(error)}`, loggerCtx, stack);
                }
            }
            if (rows.length < BATCH) return result;
        }
    }

    renewOne(ctx: RequestContext, contractId: number, today: string): Promise<AutoRenewOutcome> {
        return withAggregateLock(this.connection, ctx, `contract:${contractId}`, async tx => {
            const contract = await this.connection
                .getRepository(tx, Contract)
                .findOne({ where: { id: contractId } });
            if (!contract || !isDueForAutoRenewal(contract, today)) return 'skipped';
            if (
                (await noAutoRenewalContractTypes(this.connection, tx)).has(contract.contractType)
            ) {
                return 'skipped';
            }
            if (await this.partnerHolds(tx, contract.counterpartyId)) return 'held';
            await this.renewal.extendByTerm(tx, contract, AUTO_RENEWAL_TERM_MONTHS, REASON);
            return 'renewed';
        });
    }

    // A blocked counterparty or a partner that is not active keeps its contract as it is.
    private async partnerHolds(ctx: RequestContext, counterpartyId: unknown): Promise<boolean> {
        const rows = await ctxQuery<Array<{ held: boolean }>>(
            this.connection,
            ctx,
            `SELECT (cp."isActive" = false OR (p.id IS NOT NULL AND p.status <> 'active')) AS held
               FROM counterparty cp
               LEFT JOIN partner_counterparty l ON l."counterpartyId" = cp.id AND l."validTo" IS NULL
               LEFT JOIN partner p ON p.id = l."partnerId"
              WHERE cp.id = $1`,
            [counterpartyId],
        );
        return rows.some(row => row.held);
    }
}
