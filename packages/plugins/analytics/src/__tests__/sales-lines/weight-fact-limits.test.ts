import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { ContractConsumptionUnavailableError } from '@mivend/plugin-counterparty';

import { MAX_WEIGHT_GROUPS, WeightFactReader } from '../../sales-lines/weight-fact.reader';

describe('weight fact reader limits', () => {
    it('refuses too many groups as unavailable before any call', async () => {
        const reader = new WeightFactReader({} as never, {} as never, {} as never);
        const subjects = Array.from({ length: MAX_WEIGHT_GROUPS + 1 }, (_, i) => ({
            key: `k${i}`,
            counterpartyErpIds: ['c'],
            organizationIds: ['o'],
            from: `2026-01-01`,
            to: `2027-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
            manufacturerId: `m${i}`,
            productCategoryId: null,
        }));
        await expect(reader.read({} as RequestContext, subjects)).rejects.toBeInstanceOf(
            ContractConsumptionUnavailableError,
        );
    });
});
