import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractDependentRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

// A limit change waiting for its approval still targets the contract.
@Injectable()
export class LimitChangeContractDependent implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: ContractDependentRegistry,
    ) {}

    onModuleInit(): void {
        this.registry.register({
            reason: 'open-limit-change',
            isOpen: (ctx, contract) => this.isOpen(ctx, Number(contract.id)),
        });
    }

    async isOpen(ctx: RequestContext, contractId: number): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM contract_limit_change_target WHERE "contractId" = $1 AND "open" LIMIT 1`,
            [contractId],
        );
        return rows.length > 0;
    }
}
