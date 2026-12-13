import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Logger, ProcessContext, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { seedPlanningModels } from './planning-model-seed';

// Contours on synchronize get no migration: the same idempotent seed makes sure the reference rows and the system model exist.
@Injectable()
export class PlanningModelBootstrapService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly processContext: ProcessContext,
    ) {}

    async onApplicationBootstrap(): Promise<void> {
        if (this.processContext.isWorker) return;
        const ctx = RequestContext.empty();
        try {
            await seedPlanningModels((sql, params) => ctxQuery(this.connection, ctx, sql, params));
        } catch (err) {
            Logger.error(
                `Planning model seed failed: ${err instanceof Error ? err.message : String(err)}`,
                'SalesPlanningPlugin',
            );
            throw err;
        }
    }
}
