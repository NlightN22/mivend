import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractDependentRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

const OPEN_SQL = `SELECT 1 FROM discount_registry_entry e
    JOIN contract_commitment m ON m.id = e."contractCommitmentId"
    WHERE m."contractId" = $1 AND (e."validTo" IS NULL OR e."validTo"::date >= $3::date)
        AND (e.status IN ('draft', 'pending', 'returned')
        OR (e.status = 'materialized' AND e."stoppedAt" IS NULL
            AND (e."validTo" IS NULL OR e."validTo"::date > $2::date))) LIMIT 1`;

// Special terms given against a commitment that are undecided or outlive the contract, and have not ended themselves; stopping them is a person's decision.
@Injectable()
export class SpecialTermsContractDependent implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: ContractDependentRegistry,
    ) {}

    onModuleInit(): void {
        this.registry.register({
            reason: 'open-special-terms',
            isOpen: (ctx, contract, today) =>
                this.isOpen(ctx, Number(contract.id), contract.validTo, today),
        });
    }

    async isOpen(
        ctx: RequestContext,
        contractId: number,
        endDate: string | null,
        today: string,
    ): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(this.connection, ctx, OPEN_SQL, [
            contractId,
            endDate,
            today,
        ]);
        return rows.length > 0;
    }
}
