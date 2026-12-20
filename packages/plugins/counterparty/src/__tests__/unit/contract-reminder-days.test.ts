import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ContractSettingsService } from '../../contract-settings.service';

const days = (contractReminderDays: number[] | null | undefined): Promise<number[]> =>
    new ContractSettingsService({
        getSettings: async () => ({ customFields: { contractReminderDays } }),
    } as never).reminderDays({} as RequestContext);

describe('contract reminder thresholds', () => {
    it('defaults an unset value, keeps an empty list and orders the set one', async () => {
        expect(await days(null)).toEqual([7, 14]);
        expect(await days(undefined)).toEqual([7, 14]);
        expect(await days([])).toEqual([]);
        expect(await days([30, 3, 30, 0])).toEqual([3, 30]);
    });
});
