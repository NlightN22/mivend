import type { TransactionalConnection } from '@vendure/core';
import {
    EffectiveDateService,
    PlanPeriodPort,
    ProductRangeService,
    ProductSliceService,
    ProductTransferApplyService,
    ProductTransferPlanService,
    ProductTransferSqlService,
    TerritoryTransferApplyService,
} from '@mivend/plugin-territories';

// The real mover with no approved plan anywhere.
export function transferApply(connection: TransactionalConnection): TerritoryTransferApplyService {
    const periods = new PlanPeriodPort();
    periods.register({ latestApprovedEnd: async () => null });
    const dates = new EffectiveDateService(connection, periods);
    const ranges = new ProductRangeService(connection);
    const plans = new ProductTransferPlanService(
        new ProductTransferSqlService(connection),
        ranges,
        dates,
    );
    const products = new ProductTransferApplyService(
        connection,
        plans,
        ranges,
        new ProductSliceService(connection, ranges),
    );
    return new TerritoryTransferApplyService(connection, dates, products);
}
