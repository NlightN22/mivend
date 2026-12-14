import { describe, expect, it, vi } from 'vitest';

const register = vi.hoisted(() =>
    vi.fn().mockResolvedValue({ totalItems: 1, totalItemsCapped: false }),
);
vi.mock('../../api/rebateRegister', () => ({ fetchRebateAgreementRegister: register }));

import { countRebates } from '../../api/commercialTermsOverview';

describe('countRebates', () => {
    it('sends the ending window as date-times, which the DateTime scalar accepts', async () => {
        await countRebates(new Date('2027-03-10T15:30:00Z'));
        const ending = register.mock.calls.map(c => c[0].filter).find(f => f.periodTo);
        expect(ending.periodTo.between).toEqual({
            start: '2027-03-10T00:00:00.000Z',
            end: '2027-04-09T00:00:00.000Z',
        });
    });
});
