import { describe, expect, it } from 'vitest';

import { partnerTotalSdl } from '../../api/partner-total.schema';

describe('plan totals schema', () => {
    it('names the operations and types after the partner', () => {
        for (const name of [
            'partnerPlanTotalLevel',
            'partnerPlanTotals',
            'partnerPlanTotalsFor',
            'PartnerPlanTotalList',
        ])
            expect(partnerTotalSdl, name).toContain(name);
    });

    it('keeps no customer name', () => {
        expect(partnerTotalSdl).not.toMatch(/customer/i);
    });
});
