import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { EffectiveDateService, PlanPeriodPort } from '@mivend/plugin-territories';

import { SalesPlanPeriodSourceService } from '../../sales-plan-period-source.service';

// Test seam: sets up history by pinning the policy; unpinned it reads the real approved plans.
export class PinnedDates extends EffectiveDateService {
    private readonly pinned = new AsyncLocalStorage<string>();

    on<T>(day: string, work: () => Promise<T>): Promise<T> {
        return this.pinned.run(day, work);
    }

    override today(): string {
        return this.pinned.getStore() ?? super.today();
    }

    override async boundary(ctx: RequestContext, ids: readonly number[]): Promise<string> {
        return this.pinned.getStore() ?? super.boundary(ctx, ids);
    }
}

export function pinnedDates(connection: TransactionalConnection): PinnedDates {
    const port = new PlanPeriodPort();
    new SalesPlanPeriodSourceService(connection, port).onApplicationBootstrap();
    return new PinnedDates(connection, port);
}
