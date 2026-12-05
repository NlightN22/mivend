import type { TransactionalConnection } from '@vendure/core';
import {
    EffectiveDateService,
    ProductRangeService,
    ProductSliceService,
    ProductTransferApplyService,
    ProductTransferPlanService,
    ProductTransferSqlService,
    TerritoryTransferApplyService,
} from '@mivend/plugin-territories';

// The real mover.
export function transferApply(connection: TransactionalConnection): TerritoryTransferApplyService {
    const dates = new EffectiveDateService();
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
