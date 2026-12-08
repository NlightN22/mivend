import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { CreditTermApprovalRequestService } from '../../credit-term/credit-term-request.service';

const daysFor = async (days: number, amountKopecks: number): Promise<number> => {
    const adapter = { pictureFor: async () => ({ days, amountKopecks, documents: null }) };
    const service = new CreditTermApprovalRequestService(
        null as never,
        null as never,
        adapter as never,
        {} as never,
    );
    return service['overdueDaysWithAmount']({} as RequestContext, 1, 'RUB');
};

describe('term extension overdue days', () => {
    it('days with a zero overdue amount are not sent', async () => {
        expect(await daysFor(101, 0)).toBe(0);
    });

    it('days with an overdue amount stay unchanged', async () => {
        expect(await daysFor(101, 5_000)).toBe(101);
        expect(await daysFor(0, 0)).toBe(0);
    });
});
