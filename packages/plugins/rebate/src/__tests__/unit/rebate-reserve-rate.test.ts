import { describe, expect, it } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { RebateGoodsScopePort } from '../../rebate-goods-scope.port';
import {
    RebateReserveRateService,
    RebateReserveUnreadableError,
} from '../../rebate-reserve-rate.service';

describe('RebateReserveRateService ceilings', () => {
    it('answers unreadable, never a raw query error, when the product set is over the ceiling', async () => {
        const service = new RebateReserveRateService(
            {} as TransactionalConnection,
            {} as RebateGoodsScopePort,
        );
        const products = new Map(Array.from({ length: 10_001 }, (_, i) => [String(i), i]));
        await expect(
            service.maxRatesPpm({} as RequestContext, ['p'], products),
        ).rejects.toBeInstanceOf(RebateReserveUnreadableError);
    });
});
