import { Injectable, OnModuleInit } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractDependentRegistry } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

// A draft binds nothing; ending a filed or live agreement is a person's decision, so it holds the contract open.
@Injectable()
export class RebateContractDependent implements OnModuleInit {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly registry: ContractDependentRegistry,
    ) {}

    onModuleInit(): void {
        this.registry.register({
            reason: 'open-rebate-agreement',
            isOpen: (ctx, contract) => this.isOpen(ctx, Number(contract.id)),
        });
    }

    async isOpen(ctx: RequestContext, contractId: number): Promise<boolean> {
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM rebate_agreement_contract c JOIN rebate_agreement a ON a.uuid = c."agreementUuid"
              WHERE c."contractId" = $1 AND a.status IN ('checking', 'approval', 'active', 'suspended') LIMIT 1`,
            [contractId],
        );
        return rows.length > 0;
    }
}
