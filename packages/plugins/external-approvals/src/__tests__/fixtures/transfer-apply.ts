import type { TransactionalConnection } from '@vendure/core';
import {
    EffectiveDateService,
    PartnerTerritoryMemberService,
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
    const slices = new ProductSliceService(connection, ranges);
    const products = new ProductTransferApplyService(connection, plans, ranges, slices);
    const members = new PartnerTerritoryMemberService(
        connection,
        {} as never,
        {} as never,
        slices,
        dates,
    );
    return new TerritoryTransferApplyService(connection, dates, products, members);
}
