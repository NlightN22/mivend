import type { TransactionalConnection } from '@vendure/core';
import {
    EffectiveDateService,
    PlanPeriodPort,
    TerritoryTransferApplyService,
} from '@mivend/plugin-territories';

// The real mover with no approved plan anywhere.
export function transferApply(connection: TransactionalConnection): TerritoryTransferApplyService {
    const periods = new PlanPeriodPort();
    periods.register({ latestApprovedEnd: async () => null });
    return new TerritoryTransferApplyService(
        connection,
        new EffectiveDateService(connection, periods),
    );
}
