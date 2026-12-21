import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';

import { CounterpartyBatchLoaders } from './counterparty-batch-loaders.service';
import { findContractPaymentTerm, findInnTwins } from './counterparty-card.queries';
import type { ContractPaymentTerm, InnTwin } from './counterparty-card.queries';
import { Counterparty } from './entities/counterparty.entity';
import { hiddenOnAdmin } from './hidden-on-admin';

@Resolver('Counterparty')
export class CounterpartyCardResolver {
    constructor(
        private connection: TransactionalConnection,
        private accessScope: AccessScopeService,
        private loaders: CounterpartyBatchLoaders,
    ) {}

    @ResolveField()
    async innTwins(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<InnTwin[]> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return [];
        return findInnTwins(this.connection, this.accessScope, ctx, counterparty);
    }

    @ResolveField()
    async contractPaymentTerm(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<ContractPaymentTerm | null> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return null;
        return findContractPaymentTerm(this.connection, ctx, counterparty);
    }
}
